"""Integration tests: crawl-run bookkeeping, config lookups, Redis lock and OLX token chain on the test database."""

from datetime import UTC, date, datetime, timedelta

import pytest

from leads.crawl import runs
from leads_scraper import olx_auth
from tests.db_seed import scalar

pytestmark = pytest.mark.integration

DAY = date(2026, 11, 11)
ACTIVE = ["graana", "ilaan", "olx", "zameen"]


def _portal(db, run_id, platform):
    with db.connection() as conn:
        return conn.execute("SELECT status, error, started_at IS NOT NULL, finished_at IS NOT NULL "
                            "FROM master.crawl_run_portals WHERE run_id = %s AND platform = %s",
                            (run_id, platform)).fetchone()


def _report(db, run_id, platform, status, error=None, seen=0, new=0):
    with db.connection() as conn:
        conn.execute("UPDATE master.crawl_run_portals SET status = %s, error = %s, items_seen = %s, items_new = %s, "
                     "finished_at = now() WHERE run_id = %s AND platform = %s", (status, error, seen, new, run_id, platform))


def _old_run(db, status, hours_ago, trigger="schedule"):
    with db.connection() as conn:
        return conn.execute(
            "INSERT INTO master.crawl_runs (trigger, window_hours, status, started_at, finished_at) "
            "VALUES (%s, 26, %s, now() - make_interval(hours => %s), now()) RETURNING id",
            (trigger, status, hours_ago)).fetchone()[0]


def test_active_portals_from_config(db):
    with db.connection() as conn:
        assert runs.active_portals(conn) == ACTIVE


def test_create_run_adds_one_row_per_portal(db):
    run_id, portals = runs.create_run(db, "schedule", 26, DAY)
    assert portals == ACTIVE
    assert scalar(db, "SELECT count(*) FROM master.crawl_run_portals WHERE run_id = %s", (run_id,)) == 4
    assert scalar(db, "SELECT lock_key FROM master.crawl_runs") == "schedule:2026-11-11"


def test_create_run_twice_for_locked_trigger_returns_none(db):
    assert runs.create_run(db, "catchup", 48, DAY)
    assert runs.create_run(db, "catchup", 48, DAY) is None


def test_manual_runs_have_no_lock_key(db):
    a, _ = runs.create_run(db, "manual", 26, DAY)
    b, _ = runs.create_run(db, "manual", 26, DAY)
    assert a != b and scalar(db, "SELECT count(*) FROM master.crawl_runs WHERE lock_key IS NULL") == 2


def test_mark_portal_started(db):
    run_id, _ = runs.create_run(db, "manual", 26, DAY)
    runs.mark_portal_started(db, run_id, "olx")
    assert _portal(db, run_id, "olx")[2] is True and _portal(db, run_id, "zameen")[2] is False


def test_fail_portal_only_if_still_running(db):
    run_id, _ = runs.create_run(db, "manual", 26, DAY)
    _report(db, run_id, "olx", "success")
    assert runs.fail_portal_if_unfinished(db, run_id, "olx", "x") is False
    assert runs.fail_portal_if_unfinished(db, run_id, "zameen", "crashed") is True
    assert _portal(db, run_id, "zameen")[:2] == ("failed", "crashed")


def test_finalize_all_success(db):
    run_id, _ = runs.create_run(db, "manual", 26, DAY)
    for p in ACTIVE:
        _report(db, run_id, p, "success", seen=10, new=2)
    status, stats = runs.finalize_run(db, run_id)
    assert status == "success" and stats["seen"] == 40 and stats["new"] == 8
    assert scalar(db, "SELECT status FROM master.crawl_runs WHERE id = %s", (run_id,)) == "success"


def test_finalize_records_problems_text(db):
    run_id, _ = runs.create_run(db, "manual", 26, DAY)
    for p in ACTIVE:
        _report(db, run_id, p, "success")
    _report(db, run_id, "olx", "success", error="token expired")
    status, _ = runs.finalize_run(db, run_id)
    assert status == "partial" and scalar(db, "SELECT error FROM master.crawl_runs") == "olx: token expired"


def test_finalize_all_failed(db):
    run_id, _ = runs.create_run(db, "manual", 26, DAY)
    assert runs.finalize_run(db, run_id)[0] == "failed"
    assert _portal(db, run_id, "olx")[1] == "did not report a result"


def test_alert_on_failed_run(db):
    assert runs.should_alert(db, "00000000-0000-0000-0000-000000000000", "failed") is True


def test_no_alert_on_success(db):
    assert runs.should_alert(db, "00000000-0000-0000-0000-000000000000", "success") is False


def test_single_partial_does_not_alert(db):
    run_id = _old_run(db, "partial", 1)
    _old_run(db, "success", 25)
    assert runs.should_alert(db, str(run_id), "partial") is False


def test_needs_catchup_with_no_history(db):
    assert runs.needs_catchup(db) is True


def test_no_catchup_after_recent_good_run(db):
    _old_run(db, "success", 3)
    assert runs.needs_catchup(db) is False


def test_catchup_window_default_without_history(db):
    assert runs.catchup_window_hours(db) == runs.WINDOW_HOURS


def test_catchup_window_covers_gap(db):
    _old_run(db, "success", 50)
    assert runs.catchup_window_hours(db) in (52, 53)


def test_fresh_running_run_is_not_stale(db):
    runs.create_run(db, "manual", 26, DAY)
    assert runs.fail_stale_runs(db) == 0


def test_stale_detection_uses_given_clock(db):
    runs.create_run(db, "manual", 26, DAY)
    assert runs.fail_stale_runs(db, now=datetime.now(UTC) + timedelta(hours=5)) == 1
    assert scalar(db, "SELECT status FROM master.crawl_runs") == "failed"


def test_redis_day_lock(rds):
    assert runs.acquire_day_lock(rds, DAY) is True and runs.acquire_day_lock(rds, DAY) is False
    assert 0 < rds.ttl(runs.lock_name(DAY)) <= runs.LOCK_TTL_SECONDS


def test_olx_refresh_chain_survives_in_redis(rds):
    import redis
    text = redis.Redis.from_url(olx_auth.get_settings().celery_broker_url, decode_responses=True)  # as olx_auth uses it

    class R:
        status_code = 200

        @staticmethod
        def json():
            return {"access_token": "A", "refresh_token": "NEXT"}

    sent = []
    olx_auth.renew("ENV", rds=text, post=lambda url, data, timeout: sent.append(data["refresh_token"]) or R())
    olx_auth.renew("ENV", rds=text, post=lambda url, data, timeout: sent.append(data["refresh_token"]) or R())
    assert sent == ["ENV", "NEXT"] and text.get(olx_auth.REDIS_KEY) == "NEXT"


def test_requests_per_minute_from_config(db):
    from leads_scraper.regions import requests_per_minute
    assert requests_per_minute("graana") == scalar(db, "SELECT requests_per_minute FROM config.portals WHERE slug = 'graana'")


def test_requests_per_minute_default_for_unknown_portal(db):
    from leads_scraper.regions import requests_per_minute
    assert requests_per_minute("nope", default=7) == 7


def test_active_cities_filter_by_name(db):
    from leads_scraper.regions import active_cities
    every = active_cities("zameen")
    assert every and active_cities("zameen", every[0][0].upper()) == [every[0]]
