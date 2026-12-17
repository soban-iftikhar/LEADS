"""Unit tests: run orchestration rules, exit verdicts, settings, spiders, alerts, OLX auth, pipelines, model registry."""

import base64
import logging
import sys
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from scrapy.exceptions import DropItem

from leads import alerts
from leads.crawl import runs
from leads.lifecycle import exit_check as ec
from leads.settings import Settings
from leads_scraper import olx_auth
from leads_scraper.pipelines import CleaningPipeline
from tests.conftest import TEST_ENC_KEY, TEST_PEPPER, ctx_for, load_fixtures

pytestmark = pytest.mark.unit


# --- crawl runs: pure rules ----------------------------------------------------------------

@pytest.mark.parametrize("rows, status", [
    ([("success", None), ("success", None)], "success"),
    ([("success", None), ("success", "token expired")], "partial"),
    ([("success", None), ("failed", "x")], "partial"),
    ([("failed", "x"), ("failed", "y")], "failed"),
    ([("skipped", None), ("success", None)], "success"),
    ([("skipped", None)], "failed"),
    ([], "failed"),
    ([("running", None), ("success", None)], "partial"),
])
def test_summarize(rows, status):
    assert runs.summarize(rows) == status


def test_lock_name():
    assert runs.lock_name(date(2026, 11, 11)) == "lock:daily_refresh:2026-11-11"


PKT_DATE_ROLLS_OVER_AT_KARACHI_MIDNIGHT_CASES = [
    (datetime(2026, 11, 10, 18, 59, tzinfo=UTC), date(2026, 11, 10)),
    (datetime(2026, 11, 10, 19, 0, tzinfo=UTC), date(2026, 11, 11)),
]


def test_pkt_date_rolls_over_at_karachi_midnight():
    for utc, pkt in PKT_DATE_ROLLS_OVER_AT_KARACHI_MIDNIGHT_CASES:
        assert runs.pkt_date(utc) == pkt


def test_spider_command():
    cmd = runs.spider_command("r1", "olx", 26)
    assert cmd[:4] == [sys.executable, "-m", "scrapy", "crawl"] and cmd[4] == "olx"
    assert "since_hours=26" in cmd and "run_id=r1" in cmd and "full_scrape=true" in cmd


class FakeRedis:
    def __init__(self):
        self.store = {}

    def set(self, key, value, nx=False, ex=None):
        if nx and key in self.store:
            return None
        self.store[key] = (value, ex)
        return True


def test_day_lock_taken_once():
    r = FakeRedis()
    assert runs.acquire_day_lock(r, date(2026, 11, 11)) is True
    assert runs.acquire_day_lock(r, date(2026, 11, 11)) is False
    assert r.store["lock:daily_refresh:2026-11-11"][1] == runs.LOCK_TTL_SECONDS


def test_day_lock_per_day():
    r = FakeRedis()
    assert runs.acquire_day_lock(r, date(2026, 11, 11)) and runs.acquire_day_lock(r, date(2026, 11, 12))


def test_time_limits_are_ordered():
    assert runs.SPIDER_SOFT_LIMIT < runs.SPIDER_HARD_LIMIT < runs.STALE_RUN_HOURS * 3600


# --- exit check: pure ----------------------------------------------------------------------

T = ec.Target("m", "olx", "1119645403", "https://www.olx.com.pk/item/house-iid-1119645403", "s", "olx")


REDIRECTED_AWAY_CASES = [
    ("https://www.olx.com.pk/item/house-iid-1119645403/", False),
    ("https://www.olx.com.pk/item/new-title-iid-1119645403", False),
    ("https://www.olx.com.pk/islamabad_g4060615/houses", True),
]


def test_redirected_away():
    for final, away in REDIRECTED_AWAY_CASES:
        assert ec._redirected_away(T.url, final, T.external_id) is away


CLASSIFY_OTHER_STATUSES_UNKNOWN_CASES = [301, 302, 400]


def test_classify_other_statuses_unknown():
    for status in CLASSIFY_OTHER_STATUSES_UNKNOWN_CASES:
        assert ec.classify(T, ec.Fetched(status, T.url, "")) == "unknown"


CLASSIFY_REMOVED_PHRASES_CASES = ["Listing not found", "Ad expired", "This listing was removed",
                                  "ad has been deactivated"]


def test_classify_removed_phrases():
    for text in CLASSIFY_REMOVED_PHRASES_CASES:
        assert ec.classify(T, ec.Fetched(200, T.url, f"<p>{text}</p>")) == "gone"


def test_classify_large_page_with_challenge_word_is_alive():
    page = ec.Fetched(200, T.url, "x" * 70_000 + "captcha-delivery")
    assert ec.classify(T, page) == "alive"


# --- settings -----------------------------------------------------------------------------

def _settings(**kw):
    base = dict(database_url="postgresql://u:p@h/db", phone_hash_pepper=TEST_PEPPER, phone_enc_key=TEST_ENC_KEY)
    base.update(kw)
    return Settings(_env_file=None, **base)


def test_settings_strip_prisma_schema_param():
    assert _settings(database_url="postgresql://u:p@h/db?schema=public").database_url == "postgresql://u:p@h/db"


def test_settings_proxy_pool_parsing():
    assert _settings(scraper_proxy_urls=" http://a , ,http://b ").scraper_proxy_pool == ["http://a", "http://b"]


def test_settings_empty_proxy_pool():
    assert _settings(scraper_proxy_urls="").scraper_proxy_pool == []


def test_settings_pepper_must_be_base64():
    with pytest.raises(ValidationError, match="base64"):
        _settings(phone_hash_pepper="not base64!!")


def test_settings_pepper_min_length():
    with pytest.raises(ValidationError, match="at least 32"):
        _settings(phone_hash_pepper=base64.b64encode(b"short").decode())


def test_settings_pepper_may_be_longer():
    assert _settings(phone_hash_pepper=base64.b64encode(bytes(48)).decode())


def test_settings_enc_key_must_be_exactly_32():
    with pytest.raises(ValidationError, match="exactly 32"):
        _settings(phone_enc_key=base64.b64encode(bytes(48)).decode())


SETTINGS_BOUNDS_CASES = [("daily_scrape_hour", 24), ("daily_scrape_minute", 60),
                                          ("scraper_block_retries", 11), ("crawl_window_hours", 0)]


def test_settings_bounds():
    for field, value in SETTINGS_BOUNDS_CASES:
        with pytest.raises(ValidationError):
            _settings(**{field: value})


def test_settings_defaults():
    s = _settings()
    assert (s.marla_sqft, s.kanal_marla, s.phone_purge_days, s.celery_timezone) == (225.0, 20.0, 60, "Asia/Karachi")


# --- base spider ------------------------------------------------------------------------------

@pytest.fixture
def olx_spider():
    from leads_scraper.spiders.olx import OLXSpider
    return OLXSpider


SPIDER_TO_INT_CASES = [("5", 5), (None, None), ("", None), ("None", None), ("x", None), (7, 7)]


def test_spider_to_int():
    for value, out in SPIDER_TO_INT_CASES:
        from leads_scraper.spiders.base_spider import _to_int
        assert _to_int(value) == out


def test_spider_max_pages_modes(olx_spider):
    assert olx_spider().max_pages == 3
    assert olx_spider(full_scrape="true").max_pages == 999
    assert olx_spider(since_hours="26").max_pages == 15


def test_spider_should_dispatch_with_cap(olx_spider):
    s = olx_spider(max_records="2")
    assert s.should_dispatch()
    s.records_collected = 2
    assert not s.should_dispatch()


def test_spider_dispatch_budget(olx_spider):
    s = olx_spider(max_records="1")
    s.dispatched = 10
    assert not s.should_dispatch()


def test_spider_raw_item_context(olx_spider):
    item = olx_spider(run_id="r").raw_item({"x": 1}, category="house", purpose="sale", city="Islamabad", url="u")
    assert item["platform"] == "olx" and item["ctx"]["city"] == "Islamabad" and item["ctx"]["scraped_at"].tzinfo


def test_spider_portal_status(olx_spider):
    s = olx_spider()
    assert s.portal_status() == "success"
    s.errors = [{"error": "x"}]
    assert s.portal_status() == "failed"
    s.records_collected = 1
    assert s.portal_status() == "success"


def test_spider_blocked_with_no_pages(olx_spider):
    s = olx_spider()
    s.blocked_count = 4
    assert s.blocked_reason().startswith("blocked by portal: 4")


def test_spider_handle_error_records(olx_spider):
    s = olx_spider()
    s.handle_error(SimpleNamespace(request=SimpleNamespace(url="https://x"), value=RuntimeError("boom")))
    assert s.errors == [{"url": "https://x", "error": "boom"}]


def test_spider_platform_category_unsupported(olx_spider):
    assert olx_spider().platform_category("castle") is None


# --- alerts ---------------------------------------------------------------------------------------

def _alert_settings(monkeypatch, **kw):
    s = SimpleNamespace(resend_api_key="k", email_from="from@x", admin_alert_email="ops@x")
    s.__dict__.update(kw)
    monkeypatch.setattr(alerts, "get_settings", lambda: s)


def test_alert_not_sent_without_config(monkeypatch):
    _alert_settings(monkeypatch, resend_api_key=None)
    monkeypatch.setattr(alerts.requests, "post", lambda *a, **k: pytest.fail("must not send"))
    assert alerts.send_admin_email("s", "t") is False


def test_alert_sent(monkeypatch):
    _alert_settings(monkeypatch)
    sent = {}

    def post(url, headers, json, timeout):
        sent.update(url=url, headers=headers, json=json)
        return SimpleNamespace(raise_for_status=lambda: None)

    monkeypatch.setattr(alerts.requests, "post", post)
    assert alerts.send_admin_email("subj", "body") is True
    assert sent["headers"]["Authorization"] == "Bearer k" and sent["json"]["to"] == ["ops@x"]


def test_alert_failure_never_raises(monkeypatch):
    _alert_settings(monkeypatch)

    def post(*a, **k):
        raise ConnectionError("down")

    monkeypatch.setattr(alerts.requests, "post", post)
    assert alerts.send_admin_email("s", "t") is False


def test_crawl_run_alert_body(monkeypatch):
    got = {}
    monkeypatch.setattr(alerts, "send_admin_email", lambda subj, text: got.update(s=subj, t=text) or True)
    stats = {"portals": {"olx": {"status": "failed", "seen": 0, "new": 0, "errors": 3, "error": "blocked"}}}
    assert alerts.crawl_run_alert("r1", "failed", stats)
    assert got["s"] == "[LEADS] Crawl run failed" and "- olx: failed, seen 0, new 0, errors 3 (blocked)" in got["t"]


# --- OLX auth -------------------------------------------------------------------------------------

class MemRedis:
    def __init__(self, value=None):
        self.value = value

    def get(self, key):
        return self.value

    def set(self, key, value):
        self.value = value


def _post(responses):
    calls = []

    def post(url, data, timeout):
        calls.append(data["refresh_token"])
        status, body = responses[len(calls) - 1]
        return SimpleNamespace(status_code=status, json=lambda: body)

    return post, calls


def test_olx_renew_success_stores_new_refresh_token():
    rds = MemRedis()
    post, calls = _post([(200, {"access_token": "A", "id_token": "I", "refresh_token": "R2"})])
    assert olx_auth.renew("R1", rds=rds, post=post) == {"access_token": "A", "id_token": "I"}
    assert calls == ["R1"] and rds.value == "R2"


def test_olx_renew_tries_stored_token_first_then_env():
    post, calls = _post([(400, {}), (200, {"access_token": "A"})])
    assert olx_auth.renew("ENV", rds=MemRedis("STORED"), post=post)["access_token"] == "A"
    assert calls == ["STORED", "ENV"]


def test_olx_renew_all_refused():
    post, _ = _post([(401, {})])
    assert olx_auth.renew("ENV", rds=MemRedis(), post=post) is None


def test_olx_renew_no_tokens():
    assert olx_auth.renew(None, rds=MemRedis(), post=lambda *a, **k: pytest.fail("no call")) is None


def test_olx_renew_network_error():
    def post(*a, **k):
        raise TimeoutError

    assert olx_auth.renew("ENV", rds=MemRedis(), post=post) is None


# --- cleaning pipeline ------------------------------------------------------------------------------

@pytest.fixture
def cleaning_spider():
    return SimpleNamespace(records_rejected=0, errors=[], logger=logging.getLogger("t"))


def test_cleaning_pipeline_protects_phone(cleaning_spider):
    name, payload = load_fixtures("zameen")[0]
    rec = CleaningPipeline().process_item({"platform": "zameen", "payload": payload, "ctx": ctx_for("zameen", payload)},
                                          cleaning_spider)
    assert "_phone" not in rec and "_warnings" not in rec and "master_rejected_reason" in rec
    assert rec["external_id"] == name


def test_cleaning_pipeline_drops_unusable_payload(cleaning_spider):
    with pytest.raises(DropItem):
        CleaningPipeline().process_item({"platform": "zameen", "payload": {"detail": {}}, "ctx": ctx_for("zameen", {})},
                                        cleaning_spider)
    assert cleaning_spider.records_rejected == 1 and "normalize failed" in cleaning_spider.errors[0]["error"]


# --- model registry ------------------------------------------------------------------------------------

def test_registry_load_without_model(tmp_path):
    from leads.ml import registry
    assert registry.load(tmp_path, "price") == (None, None)


def test_registry_save_then_load(tmp_path):
    from leads.ml import registry
    version = registry.save(tmp_path, "hot", {"w": 1}, {"auc": 0.7})
    model, meta = registry.load(tmp_path, "hot")
    assert model == {"w": 1} and meta["version"] == version and meta["auc"] == 0.7
    assert not (tmp_path / "hot" / "current.json.tmp").exists()


def test_registry_refuses_other_sklearn(tmp_path):
    import json

    from leads.ml import registry
    version = registry.save(tmp_path, "price", {"w": 1}, {})
    meta_file = tmp_path / "price" / version / "meta.json"
    meta = json.loads(meta_file.read_text())
    meta["sklearn"] = "0.0.1"
    meta_file.write_text(json.dumps(meta))
    with pytest.raises(RuntimeError, match="scikit-learn"):
        registry.load(tmp_path, "price")


def test_registry_rejects_unknown_kind(tmp_path):
    from leads.ml import registry
    with pytest.raises(AssertionError):
        registry.save(tmp_path, "weather", {}, {})


# --- celery wiring ------------------------------------------------------------------------------------

CELERY_ROUTES_CASES = [("crawl.run_portal", "crawl"), ("intel.refresh_market", "intel"),
                                         ("ml.train", "intel")]


def test_celery_routes():
    for task, queue in CELERY_ROUTES_CASES:
        from celery_app import app
        route = app.conf.task_routes.get(task) or app.conf.task_routes.get(task.split(".")[0] + ".*")
        assert route["queue"] == queue


def test_celery_reliability_settings():
    from celery_app import app
    assert app.conf.task_acks_late and app.conf.task_reject_on_worker_lost and app.conf.worker_prefetch_multiplier == 1


def test_every_beat_task_is_registered():
    from celery_app import app
    app.loader.import_default_modules()
    for entry in app.conf.beat_schedule.values():
        assert entry["task"] in app.tasks


def test_exit_check_recheck_window():
    assert ec.RECHECK_AFTER == timedelta(days=3) and ec.CONFIRM_MOVED_AFTER == timedelta(days=1)
