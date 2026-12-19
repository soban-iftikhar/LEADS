"""System tests: several modules together on the test database, the way production runs them.

Flows covered:
  scrape -> clean -> store            (Scrapy pipelines, crypto, normalize, store)
  store -> resolve -> dedup -> market (geo resolver, dedup service, intel service)
  schedule -> run -> finalize         (Celery tasks, crawl runs, job requests)
  store -> exit check -> re-crawl     (lifecycle and store together)
"""

import copy
import logging
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest

from leads.crawl import runs, tasks
from leads.crypto import decrypt_phone
from leads.dedup import service as dedup_service
from leads.geo import resolver
from leads.intel import service as intel_service
from leads.lifecycle import exit_check as ec
from leads_scraper import pipelines
from leads_scraper.pipelines import CleaningPipeline, PortalPipeline
from tests.conftest import PORTALS, SCRAPED_AT, TEST_ENC_KEY, ctx_for, load_fixtures
from tests.db_seed import add_listing, add_region, drop_region, scalar

pytestmark = pytest.mark.system


# --- scrape -> clean -> store ---------------------------------------------------------------

class Engine:
    def __init__(self):
        self.closed = None

    def close_spider(self, spider, reason):
        self.closed = reason


def make_spider(platform, max_records=None):
    return SimpleNamespace(platform_name=platform, records_collected=0, records_rejected=0, items_new=0,
                           items_updated=0, errors=[], max_records=max_records, logger=logging.getLogger("sys"),
                           crawler=SimpleNamespace(engine=Engine()))


def crawl(db, platform, monkeypatch, scraped_at=SCRAPED_AT, mutate=None, max_records=None, batch=100):
    """Push every fixture of one portal through both Scrapy pipelines, as a crawl would."""
    monkeypatch.setattr(pipelines, "close_pool", lambda: None)  # the test keeps using the pool
    spider = make_spider(platform, max_records)
    clean, store = CleaningPipeline(), PortalPipeline()
    store.settings = SimpleNamespace(**{**store.settings.__dict__, "write_batch_size": batch})
    store.open_spider(spider)
    for _, payload in load_fixtures(platform):
        payload = copy.deepcopy(payload)
        if mutate:
            mutate(payload)
        rec = clean.process_item({"platform": platform, "payload": payload,
                                  "ctx": ctx_for(platform, payload, scraped_at)}, spider)
        store.process_item(rec, spider)
    store.close_spider(spider)
    return spider


@pytest.mark.parametrize("platform", PORTALS)
def test_crawl_stores_every_fixture(db, monkeypatch, platform):
    spider = crawl(db, platform, monkeypatch)
    assert spider.records_collected == 3 and spider.items_new == 3 and not spider.errors
    assert scalar(db, f"SELECT count(*) FROM {platform}.listings") == 3


@pytest.mark.parametrize("platform", PORTALS)
def test_recrawl_next_day_updates_without_duplicates(db, monkeypatch, platform):
    crawl(db, platform, monkeypatch)
    spider = crawl(db, platform, monkeypatch, scraped_at=SCRAPED_AT + timedelta(days=1))
    assert spider.items_new == 0 and spider.items_updated == 3
    assert scalar(db, f"SELECT count(*) FROM {platform}.listings") == 3
    assert scalar(db, "SELECT count(*) FROM master.listing_events") == 0


@pytest.mark.parametrize("platform", PORTALS)
def test_crawl_never_persists_plaintext_phones(db, monkeypatch, platform):
    crawl(db, platform, monkeypatch)
    with db.connection() as conn:
        phones = [decrypt_phone(e, TEST_ENC_KEY) for (e,) in conn.execute("SELECT phone_enc FROM app.contacts")]
        dump = " ".join(str(r) for r in conn.execute(f"SELECT * FROM {platform}.listings").fetchall())
        dump += " ".join(str(r) for r in conn.execute("SELECT * FROM master.listings").fetchall())
    assert all(p not in dump and p[1:] not in dump for p in phones)


def test_small_batches_write_the_same_rows(db, monkeypatch):
    spider = crawl(db, "zameen", monkeypatch, batch=1)
    assert spider.items_new == 3 and scalar(db, "SELECT count(*) FROM zameen.listings") == 3


def test_max_records_asks_engine_to_stop(db, monkeypatch):
    spider = crawl(db, "olx", monkeypatch, max_records=2)
    assert spider.crawler.engine.closed == "max_records reached"


def test_all_portals_land_in_one_master_table(db, monkeypatch):
    for p in PORTALS:
        crawl(db, p, monkeypatch)
    with db.connection() as conn:
        platforms = {r for (r,) in conn.execute("SELECT DISTINCT platform FROM master.listings")}
    assert platforms <= set(PORTALS) and len(platforms) >= 3


def test_price_drop_creates_price_change_event(db, monkeypatch):
    crawl(db, "olx", monkeypatch)

    def cut(p):
        p["detail"]["extraFields"]["price"] = int(p["detail"]["extraFields"]["price"] * 0.9)

    crawl(db, "olx", monkeypatch, scraped_at=SCRAPED_AT + timedelta(days=2), mutate=cut)
    assert scalar(db, "SELECT count(*) FROM master.listing_events WHERE type = 'PRICE_CHANGE'") == 3


def test_same_seller_on_two_listings_is_one_contact(db, monkeypatch):
    def same_phone(p):
        p["detail"]["phone"] = "0300-7654321"

    crawl(db, "graana", monkeypatch, mutate=same_phone)
    assert scalar(db, "SELECT count(*) FROM app.contacts") == 1


# --- store -> resolve -> dedup -> market --------------------------------------------------------

@pytest.fixture
def area(db):
    rid, city, ids = add_region(db, areas=[("Cedar Heights", (), 33.71, 73.06), ("Cedar Heights Block 7", (), None, None)])
    yield rid, city, ids
    drop_region(db, rid)


def _background(db, city, n=12):
    """Unrelated ads in the same area: duplicate detection learns from the whole market, never from one pair."""
    for i in range(n):
        add_listing(db, city=city, locality="Cedar Heights", price=(8 + i) * 1_000_000, size_sqft=900 + 60 * i,
                    title=f"house plot {100 + i} for sale")


def _dupes(db, city, n=2, **kw):
    text = "5 marla house orchid street 12 corner lawn marble basement servant quarter double unit"
    base = dict(city=city, locality="Cedar Heights", price=18_500_000, size_sqft=1125.0, lat=33.7101, lng=73.0601,
                phone_hash="seller-1", bedrooms=4, bathrooms=5, title=text)
    base.update(kw)
    return [add_listing(db, platform=p, **base) for p in ("zameen", "olx", "graana")[:n]]


def test_resolver_then_dedup_clusters_cross_portal_copies(db, area):
    _, city, _ = area
    _background(db, city)
    a, b = _dupes(db, city)
    assert resolver.run(db).matched == 14
    out = dedup_service.run(db)
    assert out["clusters"] == 1 and out["cross_portal"] == 1
    assert scalar(db, "SELECT count(DISTINCT cluster_id) FROM master.listings WHERE id IN (%s, %s)", (a, b)) == 1


def test_dedup_dry_run_writes_nothing(db, area):
    _, city, _ = area
    _background(db, city)
    _dupes(db, city)
    assert dedup_service.run(db, dry_run=True)["clusters"] == 1
    assert scalar(db, "SELECT count(*) FROM master.listings WHERE cluster_id IS NOT NULL") == 0


@pytest.mark.xfail(strict=True, reason="known gap: with a single candidate pair in the whole data set, EM drives the "
                   "duplicate prior to its 1e-4 floor, so even a perfect cross-portal match scores about -14 bits")
def test_lone_identical_pair_is_merged(db, area):
    _, city, _ = area
    _dupes(db, city)
    assert dedup_service.run(db, dry_run=True)["clusters"] == 1


def test_human_different_decision_splits_cluster(db, area):
    _, city, _ = area
    a, b = sorted(_dupes(db, city))
    with db.connection() as conn:
        conn.execute("INSERT INTO intel.duplicate_pairs (listing_a_id, listing_b_id, score, evidence, model_version, status) "
                     "VALUES (%s, %s, 0, '{}', 't', 'DIFFERENT')", (a, b))
    out = dedup_service.run(db)
    assert out["clusters"] == 0 and out["human_decisions_applied"] == 1


def test_human_same_decision_forces_cluster(db, area):
    _, city, _ = area
    a = add_listing(db, city=city, locality="Cedar Heights", phone_hash="p", price=9_000_000, title="plot")
    b = add_listing(db, platform="olx", city=city, locality="Cedar Heights", phone_hash="p", price=9_000_000,
                    title="plot")
    a, b = sorted([a, b])
    with db.connection() as conn:
        conn.execute("INSERT INTO intel.duplicate_pairs (listing_a_id, listing_b_id, score, evidence, model_version, status) "
                     "VALUES (%s, %s, 0, '{}', 't', 'SAME')", (a, b))
    assert dedup_service.run(db)["clusters"] == 1


def test_different_plots_by_same_agent_not_merged(db, area):
    _, city, _ = area
    add_listing(db, city=city, locality="Cedar Heights", phone_hash="agent", title="plot 49 corner 5 marla")
    add_listing(db, platform="olx", city=city, locality="Cedar Heights", phone_hash="agent",
                title="plot 51 corner 5 marla")
    assert dedup_service.run(db)["clusters"] == 0


def test_title_resolves_to_more_specific_block(db, area):
    _, city, ids = area
    mid = add_listing(db, city=city, locality="Cedar Heights", title="10 marla house in Cedar Heights Block 7")
    resolver.run(db)
    assert scalar(db, "SELECT locality_id::text FROM master.listings WHERE id = %s", (mid,)) == ids["Cedar Heights Block 7"]


def _market(db, area, prices, today):
    rid, city, ids = area
    loc = ids["Cedar Heights"]
    # distinct plot numbers: separate properties, never merged by duplicate detection
    return [add_listing(db, city=city, locality_id=loc, region_id=rid, price=p, checked_days_ago=0,
                        title=f"house plot {i + 1}") for i, p in enumerate(prices)]


def test_market_refresh_end_to_end(db, area):
    today = intel_service.today_pk()
    ids = _market(db, area, [10_000_000] * 8 + [8_000_000], today)
    r = intel_service.refresh(db, last_day=today)
    assert r.days == 1 and r.snapshots == 1 and r.signals == 9
    assert r.labels.get("below_market") == 1 and r.opportunities[0].listing_id == ids[-1]
    assert scalar(db, "SELECT label FROM intel.listing_price_signals WHERE master_listing_id = %s", (ids[-1],)) == "below_market"


def test_market_refresh_dry_run(db, area):
    today = intel_service.today_pk()
    _market(db, area, [10_000_000] * 6, today)
    with db.connection() as conn:
        conn.execute("DELETE FROM intel.listing_price_signals")
    assert intel_service.refresh(db, last_day=today, dry_run=True).signals == 6
    assert scalar(db, "SELECT count(*) FROM intel.listing_price_signals") == 0


def test_market_refresh_thin_area_has_no_baseline(db, area):
    today = intel_service.today_pk()
    _market(db, area, [10_000_000] * 3, today)
    r = intel_service.refresh(db, last_day=today, dry_run=True)
    assert r.snapshots == 0 and r.signals == 0


def test_market_backfill_counts_days(db, area):
    today = intel_service.today_pk()
    _market(db, area, [10_000_000] * 6, today)
    assert intel_service.refresh(db, last_day=today, backfill_days=3, dry_run=True).days == 4


def test_duplicates_count_once_in_market(db, area):
    rid, city, ids = area
    today = intel_service.today_pk()
    _market(db, area, [10_000_000] * 5, today)
    copies = _dupes(db, city, n=3, locality_id=ids["Cedar Heights"], region_id=rid, price=11_250_000, checked_days_ago=0)
    dedup_service.run(db)
    assert scalar(db, "SELECT count(DISTINCT cluster_id) FROM master.listings WHERE id = ANY(%s::uuid[])", (copies,)) == 1
    r = intel_service.refresh(db, last_day=today, dry_run=True)
    assert r.signals == 6  # 5 singles + 1 per cluster


# --- schedule -> run -> finalize -------------------------------------------------------------------

class Dispatch:
    def __init__(self):
        self.calls = []

    def __call__(self, run_id, portals, window):
        self.calls.append((run_id, portals, window))


def test_scheduled_run_lifecycle_success(db, rds, monkeypatch):
    sent, alerts = Dispatch(), []
    monkeypatch.setattr(tasks.app, "send_task", lambda *a, **k: alerts.append(("task", a)))
    monkeypatch.setattr(tasks, "crawl_run_alert", lambda *a: alerts.append(("alert", a)))
    monkeypatch.setattr(tasks, "get_pool", lambda: db)
    run_id = tasks.start_run("schedule", pool=db, rds=rds, dispatch=sent)
    for p in sent.calls[0][1]:
        with db.connection() as conn:
            conn.execute("UPDATE master.crawl_run_portals SET status = 'success', items_seen = 5 "
                         "WHERE run_id = %s AND platform = %s", (run_id, p))
    assert tasks.finalize_run([], run_id) == "success"
    assert alerts == [("task", ("intel.refresh_market",))]


def test_scheduled_run_all_failed_alerts_admin(db, rds, monkeypatch):
    sent, alerts = Dispatch(), []
    monkeypatch.setattr(tasks.app, "send_task", lambda *a, **k: alerts.append("task"))
    monkeypatch.setattr(tasks, "crawl_run_alert", lambda *a: alerts.append("alert"))
    monkeypatch.setattr(tasks, "get_pool", lambda: db)
    run_id = tasks.start_run("schedule", pool=db, rds=rds, dispatch=sent)
    assert tasks.finalize_run([], run_id) == "failed" and alerts == ["alert"]


def test_catchup_after_downtime_starts_a_run(db, rds, monkeypatch):
    sent = Dispatch()
    with db.connection() as conn:
        conn.execute("INSERT INTO master.crawl_runs (trigger, window_hours, status, started_at, finished_at) "
                     "VALUES ('schedule', 26, 'success', now() - interval '60 hours', now() - interval '59 hours')")
        conn.execute("INSERT INTO master.crawl_runs (trigger, window_hours, status, started_at) "
                     "VALUES ('manual', 26, 'running', now() - interval '6 hours')")
    real_start = tasks.start_run
    monkeypatch.setattr(tasks, "get_pool", lambda: db)
    monkeypatch.setattr(tasks, "start_run", lambda trigger, window: real_start(trigger, window, pool=db, rds=rds,
                                                                              dispatch=sent))
    run_id = tasks.catchup_check()
    assert run_id and sent.calls[0][2] >= 60
    assert scalar(db, "SELECT count(*) FROM master.crawl_runs WHERE status = 'failed'") == 1


def test_web_job_request_starts_manual_run(db, monkeypatch):
    from leads.jobs import tasks as job_tasks
    started = []
    monkeypatch.setattr(job_tasks, "get_pool", lambda: db)
    monkeypatch.setattr(job_tasks, "start_run", lambda trigger, **_: started.append(trigger) or "run-1")
    with db.connection() as conn:
        conn.execute("INSERT INTO ops.job_requests (type, payload) VALUES ('CRAWL_MANUAL', '{\"by\": \"admin\"}')")
    assert job_tasks.dispatch_requests() == 1 and started == ["manual"]
    with db.connection() as conn:
        status, payload = conn.execute("SELECT status::text, payload FROM ops.job_requests").fetchone()
    assert status == "DONE" and payload == {"by": "admin", "run_id": "run-1"}


def test_run_portal_task_failure_marks_portal(db, monkeypatch):
    run_id, _ = runs.create_run(db, "manual", 26, date(2026, 11, 11))
    monkeypatch.setattr(tasks, "get_pool", lambda: db)
    monkeypatch.setattr(runs, "run_portal_process",
                        lambda *a, **k: {"platform": "olx", "returncode": 1, "error": "spider exited with code 1"})
    result = tasks.run_portal.apply(args=(run_id, "olx", 26), retries=2).get()
    assert result["returncode"] == 1
    assert scalar(db, "SELECT status FROM master.crawl_run_portals WHERE run_id = %s AND platform = 'olx'",
                  (run_id,)) == "failed"


# --- store -> exit check -> re-crawl --------------------------------------------------------------------

def test_sold_listing_exits_then_returns_when_relisted(db, monkeypatch):
    crawl(db, "zameen", monkeypatch)
    with db.connection() as conn:
        conn.execute("UPDATE master.listings SET last_checked_at = now() - interval '5 days'")
    r = ec.run(db, ["zameen"], per_platform=10, fetch=lambda u: ec.Fetched(404, u, ""), pace=lambda p: 0,
               sleep=lambda s: None)
    assert r.exited == scalar(db, "SELECT count(*) FROM master.listings WHERE status = 'exited'") > 0
    assert scalar(db, "SELECT count(*) FROM zameen.listings WHERE status = 'exited'") == r.exited
    crawl(db, "zameen", monkeypatch, scraped_at=datetime.now(UTC))
    assert scalar(db, "SELECT count(*) FROM master.listings WHERE status = 'exited'") == 0


def test_exit_check_runs_portals_round_robin(db):
    for p in ("zameen", "olx"):
        for _ in range(3):
            add_listing(db, platform=p)
    order = []

    def fetch(url):
        order.append("olx" if "olx" in url else "zameen")
        return ec.Fetched(200, url, "ad")

    r = ec.run(db, ["zameen", "olx"], per_platform=10, fetch=fetch, pace=lambda p: 0, sleep=lambda s: None)
    assert r.alive == 6 and order[:2] in (["zameen", "olx"], ["olx", "zameen"])


def test_blocked_portal_skipped_while_other_continues(db):
    for p in ("zameen", "olx"):
        for _ in range(7):
            add_listing(db, platform=p)

    def fetch(url):
        return ec.Fetched(403, url, "") if "zameen" in url else ec.Fetched(200, url, "ad")

    r = ec.run(db, ["zameen", "olx"], per_platform=10, fetch=fetch, pace=lambda p: 0, sleep=lambda s: None)
    assert r.skipped_platforms == ["zameen"] and r.alive == 7 and r.exited == 0
