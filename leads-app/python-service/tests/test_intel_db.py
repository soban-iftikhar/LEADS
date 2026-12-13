"""Market refresh end to end on Postgres: master.listings -> intel snapshots, signals, benchmarks."""

import uuid
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from leads.intel import service
from tests.intel_sim import simulate

DAY = date(2026, 12, 6)
PK = ZoneInfo("Asia/Karachi")


def _ts(d: date) -> datetime:
    return datetime.combine(d, time(12), PK)


def _seed(pool, sim):
    region = str(uuid.uuid4())
    with pool.connection() as conn, conn.transaction():
        conn.execute("TRUNCATE intel.area_price_snapshots, intel.listing_price_signals, intel.area_benchmarks")
        conn.execute("DELETE FROM config.localities WHERE slug LIKE 'sim-%'")
        conn.execute("DELETE FROM config.regions WHERE slug LIKE 'sim-%'")
        conn.execute("INSERT INTO config.regions (id, name, slug, active) VALUES (%s, %s, %s, true)",
                     (region, f"Sim {region[:8]}", f"sim-{region[:8]}"))
        for loc, slug in sim.localities.items():
            conn.execute("INSERT INTO config.localities (id, region_id, name, slug) VALUES (%s, %s, %s, %s)",
                         (loc, region, slug, f"sim-{slug}-{loc[:6]}"))
        with conn.cursor().copy(
            "COPY master.listings (id, platform, external_id, url, title, category, purpose, price_raw, price_pkr, "
            "size_raw, size_value, size_unit, size_sqft, city, locality, location_text, listed_at, listed_at_precision, "
            "scraped_at, first_seen_at, last_seen_at, content_hash, locality_id, status, exited_at, source_row_id, "
            "source_schema, cluster_id) FROM STDIN"
        ) as cp:
            for r in sim.rows:
                start, seen = _ts(r.on_market_from), _ts(r.seen_at)
                cp.write_row((r.id, "zameen", r.id, f"https://x/{r.id}", "t", r.category, "sale", "x", r.price_pkr,
                              "x", r.size_sqft / 225, "marla", r.size_sqft, "Islamabad", "x", "x", start, "exact",
                              seen, start, seen, "h", r.locality_id, "active" if r.active else "exited",
                              None if r.active else _ts(r.on_market_to), str(uuid.uuid4()), "zameen", r.cluster_id))


def test_refresh_writes_history_signals_and_benchmarks(db):
    sim = simulate(DAY)
    _seed(db, sim)

    dry = service.refresh(db, last_day=DAY, backfill_days=29, dry_run=True)
    with db.connection() as conn:
        assert conn.execute("SELECT count(*) FROM intel.area_price_snapshots").fetchone()[0] == 0

    r = service.refresh(db, last_day=DAY, backfill_days=29)
    assert (r.snapshots, r.signals, r.labels) == (dry.snapshots, dry.signals, dry.labels)
    assert r.days == 30 and r.signals > 0 and r.labels.get("below_market", 0) > 0

    with db.connection() as conn:
        n_days, n_snaps = conn.execute("SELECT count(DISTINCT day), count(*) FROM intel.area_price_snapshots").fetchone()
        assert n_days == 30 and n_snaps == r.snapshots
        assert conn.execute("SELECT count(*) FROM intel.listing_price_signals").fetchone()[0] == r.signals
        # the same SQL the dashboard runs reads what we wrote
        assert conn.execute("""SELECT count(*) FROM intel.area_price_snapshots
                               WHERE category = 'HOUSE' AND size_band = '10' AND day = %s""", (DAY,)).fetchone()[0] > 0
        assert conn.execute("SELECT count(*) FROM intel.area_benchmarks WHERE size_band = 'all'").fetchone()[0] > 0

    # idempotent: a second run for the day replaces its rows, never duplicates
    count_day = "SELECT count(*) FROM intel.area_price_snapshots WHERE day = %s"
    with db.connection() as conn:
        before = conn.execute(count_day, (DAY,)).fetchone()[0]
    again = service.refresh(db, last_day=DAY)
    with db.connection() as conn:
        assert conn.execute(count_day, (DAY,)).fetchone()[0] == before == again.snapshots
        assert conn.execute("SELECT count(*) FROM intel.area_price_snapshots").fetchone()[0] == n_snaps
        assert conn.execute("SELECT count(*) FROM intel.listing_price_signals").fetchone()[0] == r.signals
    assert all(o.day == DAY and o.label == "below_market" for o in r.opportunities)
