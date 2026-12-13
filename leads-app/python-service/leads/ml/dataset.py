"""Loads training data from Postgres into DataFrames. No feature logic here (features.py).

Two frames:
  listings: one row per sale listing with a locality (static attributes, lifecycle dates)
  prices:   price history from master.listing_events (PRICE_CHANGE), to rebuild what the
            asking price was on any past day without peeking at later changes
"""

from __future__ import annotations

import pandas as pd

_LISTINGS_SQL = """
SELECT m.id::text AS id, m.platform, m.category, m.locality_id::text AS locality_id,
       m.region_id::text AS region_id, m.cluster_id::text AS cluster_id,
       m.source_row_id::text AS source_row_id,
       m.price_pkr::float8 AS price_now, m.size_sqft::float8 AS size_sqft,
       m.bedrooms, m.bathrooms, m.built_year, m.is_furnished, m.is_verified, m.is_featured, m.is_agency,
       (m.latitude IS NOT NULL) AS has_location,
       COALESCE(cardinality(m.image_urls), 0) AS n_images,
       COALESCE(cardinality(m.amenities), 0) AS n_amenities,
       COALESCE(length(m.description), 0) AS desc_len,
       lower(COALESCE(m.title, '') || ' ' || COALESCE(left(m.description, 2000), '')) AS text,
       LEAST(m.listed_at, m.first_seen_at) AS first_seen,
       m.last_checked_at, m.exited_at, m.status, m.portal_expires_at
FROM master.listings m
WHERE m.purpose = 'sale' AND m.archived_at IS NULL AND m.locality_id IS NOT NULL
  AND m.price_pkr > 0 AND m.size_sqft > 0
"""

_PRICES_SQL = """
SELECT e.listing_id::text AS source_row_id, e.at,
       NULLIF(e.old->>'price_pkr', '')::float8 AS old_price,
       NULLIF(e.new->>'price_pkr', '')::float8 AS new_price
FROM master.listing_events e
WHERE e.type = 'PRICE_CHANGE'
ORDER BY e.listing_id, e.at
"""

_FIRST_EXIT_SQL = "SELECT min(at) FROM master.listing_events WHERE type IN ('EXIT', 'EXIT_SUSPECT')"


def load(pool) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp | None]:
    """(listings, price_changes, exit_tracking_started)."""
    with pool.connection() as conn:
        cur = conn.execute(_LISTINGS_SQL)
        listings = pd.DataFrame(cur.fetchall(), columns=[c.name for c in cur.description])
        cur = conn.execute(_PRICES_SQL)
        prices = pd.DataFrame(cur.fetchall(), columns=[c.name for c in cur.description])
        started = conn.execute(_FIRST_EXIT_SQL).fetchone()[0]
    for col in ("first_seen", "last_checked_at", "exited_at", "portal_expires_at"):
        listings[col] = pd.to_datetime(listings[col], utc=True)
    if len(prices):
        prices["at"] = pd.to_datetime(prices["at"], utc=True)
    return listings, prices, (pd.Timestamp(started).tz_convert("UTC") if started else None)
