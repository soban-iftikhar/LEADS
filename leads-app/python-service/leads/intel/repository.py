"""Database access for the market intelligence engine (master.listings -> intel.*)."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, timedelta

from psycopg_pool import ConnectionPool

from leads.intel.engine import (
    CATEGORIES,
    MARLA_SQFT,
    WINDOW_DAYS,
    Baseline,
    GroupKey,
    ListingRow,
    PriceSignal,
    Snapshot,
)

TZ = "Asia/Karachi"  # a "day" is a Pakistani calendar day, as on the dashboard

# Every sale listing that overlaps [first_day - window, last_day] in houses/plots with a
# known locality. A listing's market time starts at the earlier of the portal's listed
# date and our first sighting, and ends when it exited (or was last seen) unless active.
_LOAD_SQL = f"""
SELECT id::text, locality_id::text, category, price_pkr, size_sqft::float8,
       (LEAST(listed_at, first_seen_at) AT TIME ZONE '{TZ}')::date AS on_market_from,
       CASE WHEN status = 'active' THEN NULL
            ELSE (COALESCE(exited_at, last_seen_at) AT TIME ZONE '{TZ}')::date END AS on_market_to,
       (last_seen_at AT TIME ZONE '{TZ}')::date AS seen_at,
       status = 'active' AS active,
       cluster_id::text
FROM master.listings
WHERE purpose = 'sale' AND archived_at IS NULL AND locality_id IS NOT NULL
  AND category = ANY(%(categories)s)
  AND LEAST(listed_at, first_seen_at) < (%(last_day)s::date + 1)::timestamp AT TIME ZONE '{TZ}'
  AND (status = 'active' OR COALESCE(exited_at, last_seen_at)
       >= (%(first_day)s::date - %(window)s + 1)::timestamp AT TIME ZONE '{TZ}')
"""


def load_rows(pool: ConnectionPool, first_day: date, last_day: date) -> list[ListingRow]:
    params = {"categories": list(CATEGORIES), "first_day": first_day, "last_day": last_day, "window": WINDOW_DAYS}
    with pool.connection() as conn:
        rows = conn.execute(_LOAD_SQL, params).fetchall()
    return [ListingRow(*r) for r in rows]


def save_snapshots(pool: ConnectionPool, day: date, rows: Iterable[Snapshot]) -> int:
    """Replaces the day's snapshots atomically, so a group that fell below the minimum
    sample since an earlier run that day does not keep a stale median."""
    rows = list(rows)
    with pool.connection() as conn, conn.transaction():
        conn.execute("DELETE FROM intel.area_price_snapshots WHERE day = %s", (day,))
        with conn.cursor().copy(
            "COPY intel.area_price_snapshots (locality_id, category, size_band, day, median_per_marla, listings) FROM STDIN"
        ) as cp:
            for s in rows:
                cp.write_row((s.locality_id, s.category, s.size_band, s.day, s.median_per_marla, s.listings))
    return len(rows)


def save_signals(pool: ConnectionPool, rows: Iterable[PriceSignal]) -> int:
    """Replaces all current signals in one transaction (readers see old or new, never half)."""
    rows = list(rows)
    with pool.connection() as conn, conn.transaction():
        conn.execute("DELETE FROM intel.listing_price_signals")
        with conn.cursor().copy(
            "COPY intel.listing_price_signals (master_listing_id, locality_id, category, size_band, price_per_marla, "
            "baseline_per_marla, deviation_pct, label, confidence, sample_size, day) FROM STDIN"
        ) as cp:
            for s in rows:
                cp.write_row((s.listing_id, s.locality_id, s.category, s.size_band, s.price_per_marla,
                              s.baseline_per_marla, s.deviation_pct, s.label, s.confidence, s.sample_size, s.day))
    return len(rows)


def save_benchmarks(pool: ConnectionPool, baselines: dict[GroupKey, Baseline]) -> int:
    """Current per-area benchmark (per sqft, as intel.area_benchmarks stores it), replaced whole."""
    with pool.connection() as conn, conn.transaction():
        conn.execute("DELETE FROM intel.area_benchmarks WHERE purpose = 'SALE'")
        with conn.cursor().copy(
            "COPY intel.area_benchmarks (locality_id, category, purpose, size_band, median_price_per_sqft, "
            "p25, p75, sample_size, computed_at) FROM STDIN"
        ) as cp:
            for (loc, cat, band), b in baselines.items():
                cp.write_row((loc, cat, "SALE", band, round(b.median / MARLA_SQFT, 2), round(b.p25 / MARLA_SQFT, 2),
                              round(b.p75 / MARLA_SQFT, 2), b.sample_size, "now"))
    return len(baselines)


def days(first: date, last: date) -> list[date]:
    return [first + timedelta(days=i) for i in range((last - first).days + 1)]
