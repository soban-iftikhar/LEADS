"""Seeding helpers shared by the integration and system tests (not a test module)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta


def add_listing(pool, *, platform="zameen", external_id=None, city="Islamabad", locality="G-13", title="t",
                description=None, category="house", purpose="sale", price=10_000_000, size_sqft=1125.0,
                lat=None, lng=None, phone_hash=None, bedrooms=None, bathrooms=None, status="active",
                checked_days_ago=5, region_id=None, locality_id=None, url=None) -> str:
    """Insert one master.listings row and return its id."""
    mid, src = str(uuid.uuid4()), str(uuid.uuid4())
    ext = external_id or uuid.uuid4().hex[:10]
    when = datetime.now(UTC) - timedelta(days=checked_days_ago)
    with pool.connection() as conn:
        conn.execute(
            """INSERT INTO master.listings (id, platform, external_id, url, title, description, category, purpose,
               price_raw, price_pkr, size_raw, size_value, size_unit, size_sqft, city, locality, location_text,
               listed_at, listed_at_precision, scraped_at, first_seen_at, last_seen_at, last_checked_at, content_hash,
               source_row_id, source_schema, latitude, longitude, phone_hash, bedrooms, bathrooms, status,
               region_id, locality_id, exited_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'x', %s, 'x', %s, 'sqft', %s, %s, %s, 'x', %s, 'exact', %s, %s,
                       %s, %s, 'h', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (mid, platform, ext, url or f"https://www.{platform}.com/Property/x-{ext}-1.html", title, description,
             category, purpose, price, size_sqft, size_sqft, city, locality, when, when, when, when, when, src,
             platform, lat, lng, phone_hash, bedrooms, bathrooms, status, region_id, locality_id,
             None if status == "active" else when))
    return mid


def add_region(pool, name: str | None = None, areas=()) -> tuple[str, str, dict[str, str]]:
    """A fresh active region with localities. areas: (name, aliases, lat, lng). Returns (id, name, {area: id})."""
    rid = str(uuid.uuid4())
    name = name or f"Itest {rid[:8]}"
    ids = {}
    with pool.connection() as conn, conn.transaction():
        conn.execute("INSERT INTO config.regions (id, name, slug, active) VALUES (%s, %s, %s, true)",
                     (rid, name, f"itest-{rid[:8]}"))
        for area, aliases, lat, lng in areas:
            lid = str(uuid.uuid4())
            conn.execute("INSERT INTO config.localities (id, region_id, name, slug, aliases, lat, lng) "
                         "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                         (lid, rid, area, f"itest-{lid[:8]}", list(aliases), lat, lng))
            ids[area] = lid
    return rid, name, ids


def drop_region(pool, rid: str) -> None:
    with pool.connection() as conn, conn.transaction():
        conn.execute("UPDATE master.listings SET locality_id = NULL, region_id = NULL WHERE region_id = %s", (rid,))
        conn.execute("DELETE FROM config.localities WHERE region_id = %s", (rid,))
        conn.execute("DELETE FROM config.regions WHERE id = %s", (rid,))


def scalar(pool, query: str, params=()):
    with pool.connection() as conn:
        row = conn.execute(query, params).fetchone()
    return None if row is None else row[0]
