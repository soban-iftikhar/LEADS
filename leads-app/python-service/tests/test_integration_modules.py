"""Integration tests: exit tracker writes, dedup repository, locality resolver, market and ML data access on Postgres."""

import uuid
from datetime import date

import pytest

from leads.dedup import repository as dedup_repo
from leads.geo import resolver
from leads.intel import engine
from leads.intel import repository as intel_repo
from leads.lifecycle import exit_check as ec
from tests.db_seed import add_listing, add_region, drop_region, scalar

pytestmark = pytest.mark.integration


def _target(db, mid):
    with db.connection() as conn:
        row = conn.execute("SELECT id::text, platform, external_id, url, source_row_id::text, source_schema "
                           "FROM master.listings WHERE id = %s", (mid,)).fetchone()
    return ec.Target(*row)


# --- exit tracker ----------------------------------------------------------------------------

def test_apply_alive_updates_check_time(db):
    mid = add_listing(db)
    before = scalar(db, "SELECT last_checked_at FROM master.listings")
    with db.connection() as conn:
        assert ec.apply(conn, _target(db, mid), "alive") == "alive"
    assert scalar(db, "SELECT last_checked_at FROM master.listings") > before


def test_apply_gone_exits_and_logs_event(db):
    mid = add_listing(db)
    with db.connection() as conn:
        assert ec.apply(conn, _target(db, mid), "gone") == "exited"
    assert scalar(db, "SELECT status FROM master.listings") == "exited"
    assert scalar(db, "SELECT new->>'master_id' FROM master.listing_events WHERE type = 'EXIT'") == mid


def test_apply_first_move_is_only_suspected(db):
    mid = add_listing(db)
    with db.connection() as conn:
        assert ec.apply(conn, _target(db, mid), "moved") == "moved_pending"
    assert scalar(db, "SELECT count(*) FROM master.listing_events WHERE type = 'EXIT_SUSPECT'") == 1
    assert scalar(db, "SELECT status FROM master.listings") == "active"


def test_apply_unknown_changes_nothing(db):
    mid = add_listing(db)
    with db.connection() as conn:
        assert ec.apply(conn, _target(db, mid), "unknown") == "unknown"
    assert scalar(db, "SELECT count(*) FROM master.listing_events") == 0


def test_mark_rejects_unknown_schema(db):
    t = ec.Target("x", "zameen", "1", "u", "s", "public")
    with db.connection() as conn, pytest.raises(ValueError):
        ec._mark(conn, t, exited=True)


def test_recently_checked_listing_is_not_a_target(db):
    add_listing(db, checked_days_ago=1)
    r = ec.run(db, ["zameen"], per_platform=10, fetch=lambda u: pytest.fail("no fetch"), pace=lambda p: 0,
               sleep=lambda s: None)
    assert r.checked == 0


def test_run_respects_per_platform_limit(db):
    for _ in range(5):
        add_listing(db)
    r = ec.run(db, ["zameen"], per_platform=2, fetch=lambda u: ec.Fetched(200, u, "ad"), pace=lambda p: 0,
               sleep=lambda s: None)
    assert r.checked == 2 and r.alive == 2


# --- dedup repository ---------------------------------------------------------------------------

def test_load_ads_reads_active_listings_only(db):
    add_listing(db, title="A", description="b", bedrooms=3, lat=33.6, lng=73.0)
    add_listing(db, status="exited")
    ads = dedup_repo.load_ads(db)
    assert len(ads) == 1 and ads[0].text == "A b" and ads[0].bedrooms == 3 and ads[0].lat == pytest.approx(33.6)


def test_save_clusters_sets_cluster_ids(db):
    a, b, c = add_listing(db), add_listing(db), add_listing(db)
    assert dedup_repo.save_clusters(db, [(a, [a, b])]) == 1
    assert scalar(db, "SELECT count(DISTINCT cluster_id) FROM master.listings WHERE id IN (%s, %s)", (a, b)) == 1
    assert scalar(db, "SELECT cluster_id FROM master.listings WHERE id = %s", (c,)) is None


def test_save_clusters_replaces_previous(db):
    a, b = add_listing(db), add_listing(db)
    dedup_repo.save_clusters(db, [(a, [a, b])])
    dedup_repo.save_clusters(db, [])
    assert scalar(db, "SELECT count(*) FROM intel.listing_clusters") == 0
    assert scalar(db, "SELECT count(*) FROM master.listings WHERE cluster_id IS NOT NULL") == 0


def test_review_queue_saved_and_decisions_kept(db):
    a, b, c = sorted([add_listing(db), add_listing(db), add_listing(db)])
    dedup_repo.save_pairs(db, [(a, b, 2.5, {"price": 3.1}), (a, c, 1.0, {})], "test")
    with db.connection() as conn:
        conn.execute("UPDATE intel.duplicate_pairs SET status = 'SAME' WHERE listing_b_id = %s", (b,))
    dedup_repo.save_pairs(db, [], "test")
    assert dedup_repo.load_decisions(db) == {(a, b): "SAME"}
    assert scalar(db, "SELECT count(*) FROM intel.duplicate_pairs") == 1


def test_save_pairs_does_not_overwrite_decided_pair(db):
    a, b = sorted([add_listing(db), add_listing(db)])
    dedup_repo.save_pairs(db, [(a, b, 2.0, {})], "test")
    with db.connection() as conn:
        conn.execute("UPDATE intel.duplicate_pairs SET status = 'DIFFERENT'")
    dedup_repo.save_pairs(db, [(a, b, 3.0, {})], "test")
    assert scalar(db, "SELECT status FROM intel.duplicate_pairs") == "DIFFERENT"


# --- locality resolver ------------------------------------------------------------------------------

@pytest.fixture
def region(db):
    rid, name, ids = add_region(db, areas=[("Alpha Enclave", (), 33.70, 73.05), ("Alpha Enclave Block 7", (), None, None),
                                           ("Q-9", ("Q9",), None, None)])
    yield rid, name, ids
    drop_region(db, rid)


def test_resolver_run_fills_locality_ids(db, region):
    rid, city, ids = region
    m1 = add_listing(db, city=city, locality="Alpha Enclave")
    m2 = add_listing(db, city=city, locality="q 9")
    r = resolver.run(db)
    assert r.matched == 2
    assert scalar(db, "SELECT locality_id::text FROM master.listings WHERE id = %s", (m1,)) == ids["Alpha Enclave"]
    assert scalar(db, "SELECT locality_id::text FROM master.listings WHERE id = %s", (m2,)) == ids["Q-9"]


def test_resolver_region_only_when_area_unknown(db, region):
    rid, city, _ = region
    mid = add_listing(db, city=city, locality="Nowhere Gardens")
    r = resolver.run(db)
    assert r.region_only == 1 and scalar(db, "SELECT region_id::text FROM master.listings WHERE id = %s", (mid,)) == rid
    assert scalar(db, "SELECT locality_id FROM master.listings WHERE id = %s", (mid,)) is None


def test_resolver_dry_run_writes_nothing(db, region):
    _, city, _ = region
    add_listing(db, city=city, locality="Alpha Enclave")
    assert resolver.run(db, dry_run=True).matched == 1
    assert scalar(db, "SELECT locality_id FROM master.listings") is None


def test_resolver_uses_map_pin(db, region):
    _, city, ids = region
    mid = add_listing(db, city=city, locality="", lat=33.701, lng=73.051)
    assert resolver.run(db).by_method["nearest"] == 1
    assert scalar(db, "SELECT locality_id::text FROM master.listings WHERE id = %s", (mid,)) == ids["Alpha Enclave"]


# --- market data access ---------------------------------------------------------------------------------

def test_load_rows_only_sale_houses_and_plots_with_locality(db, region):
    rid, city, ids = region
    loc = ids["Alpha Enclave"]
    add_listing(db, city=city, locality_id=loc, region_id=rid)
    add_listing(db, city=city, locality_id=loc, region_id=rid, purpose="rent")
    add_listing(db, city=city, locality_id=loc, region_id=rid, category="flat")
    add_listing(db, city=city)  # no locality
    today = date.today()
    rows = intel_repo.load_rows(db, today, today)
    assert len(rows) == 1 and rows[0].locality_id == loc and rows[0].active


def test_save_snapshots_replaces_the_day(db, region):
    _, _, ids = region
    loc = ids["Alpha Enclave"]
    day = date(2026, 12, 1)
    with db.connection() as conn:
        conn.execute("DELETE FROM intel.area_price_snapshots WHERE locality_id = %s", (loc,))
    snap = engine.Snapshot(loc, "HOUSE", "5", day, 2_000_000.0, 6)
    intel_repo.save_snapshots(db, day, [snap, engine.Snapshot(loc, "PLOT", "5", day, 1.0, 5)])
    intel_repo.save_snapshots(db, day, [snap])
    assert scalar(db, "SELECT count(*) FROM intel.area_price_snapshots WHERE day = %s AND locality_id = %s", (day, loc)) == 1
    with db.connection() as conn:
        conn.execute("DELETE FROM intel.area_price_snapshots WHERE locality_id = %s", (loc,))


def test_save_signals_and_benchmarks(db, region):
    rid, city, ids = region
    loc = ids["Alpha Enclave"]
    mid = add_listing(db, city=city, locality_id=loc, region_id=rid)
    sig = engine.PriceSignal(mid, loc, "HOUSE", "5", 1.0, 1.2, -16.7, "below_market", "low", 5, date(2026, 12, 1))
    assert intel_repo.save_signals(db, [sig]) == 1
    assert scalar(db, "SELECT label FROM intel.listing_price_signals WHERE master_listing_id = %s", (mid,)) == "below_market"
    base = engine.Baseline(2_250_000.0, 5, 2_000_000.0, 2_500_000.0, 0)
    intel_repo.save_benchmarks(db, {(loc, "HOUSE", "5"): base})
    assert float(scalar(db, "SELECT median_price_per_sqft FROM intel.area_benchmarks WHERE locality_id = %s", (loc,))) == 10_000.0
    with db.connection() as conn:
        conn.execute("DELETE FROM intel.area_benchmarks WHERE locality_id = %s", (loc,))
        conn.execute("DELETE FROM intel.listing_price_signals")


def test_repository_days_inclusive():
    assert intel_repo.days(date(2026, 1, 30), date(2026, 2, 2)) == [date(2026, 1, 30), date(2026, 1, 31),
                                                                     date(2026, 2, 1), date(2026, 2, 2)]


def test_ml_dataset_load(db, region):
    from leads.ml import dataset
    rid, city, ids = region
    add_listing(db, city=city, locality_id=ids["Alpha Enclave"], region_id=rid, title="Corner House")
    listings, prices, started = dataset.load(db)
    assert len(listings) == 1 and listings.loc[0, "text"].startswith("corner house")
    assert prices.empty and started is None
    assert str(listings["first_seen"].dt.tz) == "UTC"


def test_heartbeat_task_writes_row(db):
    from leads.ops.tasks import heartbeat
    heartbeat()
    heartbeat()
    assert scalar(db, "SELECT count(*) FROM ops.heartbeats WHERE service = 'beat'") == 1


def test_unknown_uuid_is_ignored_by_decisions(db):
    assert dedup_repo.load_decisions(db) == {} and uuid.UUID(add_listing(db))
