"""Load ads from master.listings and save the clusters back (cluster_id + intel.listing_clusters)."""

from __future__ import annotations

import uuid

from psycopg.types.json import Jsonb

from leads.dedup.model import Ad

_LOAD = """
SELECT id::text, platform, purpose, category, price_pkr::float8, size_sqft::float8, bedrooms, bathrooms,
       latitude::float8, longitude::float8, phone_hash, city, locality,
       concat_ws(' ', title, description), last_seen_at, COALESCE(cardinality(image_urls), 0)
FROM master.listings
WHERE archived_at IS NULL AND status = 'active'
"""


def load_ads(pool) -> list[Ad]:
    with pool.connection() as conn, conn.cursor() as cur:
        cur.execute(_LOAD)
        return [Ad(id=r[0], platform=r[1], purpose=r[2], category=r[3], price=r[4], size_sqft=r[5],
                   bedrooms=r[6], bathrooms=r[7], lat=r[8], lng=r[9], phone_hash=r[10], city=r[11],
                   locality=r[12], text=r[13] or "", seen_at=r[14], n_images=r[15]) for r in cur.fetchall()]


def save_clusters(pool, clusters: list[tuple[str, list[str]]]) -> int:
    """Replace all clusters with `clusters` = [(canonical id, member ids)], atomically."""
    with pool.connection() as conn, conn.transaction(), conn.cursor() as cur:
        cur.execute("DELETE FROM intel.listing_clusters")
        cur.execute("UPDATE master.listings SET cluster_id = NULL WHERE cluster_id IS NOT NULL")
        for canon, members in clusters:
            cid = str(uuid.uuid4())
            cur.execute("INSERT INTO intel.listing_clusters (id, canonical_master_listing_id, member_ids) "
                        "VALUES (%s, %s, %s)", (cid, canon, members))
            cur.execute("UPDATE master.listings SET cluster_id = %s WHERE id = ANY(%s::uuid[])", (cid, members))
    return len(clusters)


def load_decisions(pool) -> dict[tuple[str, str], str]:
    """What people decided: {(id_a, id_b): "SAME" | "DIFFERENT"}, ids ordered so a < b."""
    with pool.connection() as conn, conn.cursor() as cur:
        cur.execute("SELECT listing_a_id::text, listing_b_id::text, status FROM intel.duplicate_pairs WHERE status <> 'PENDING'")
        return {(a, b): s for a, b, s in cur.fetchall()}


def save_pairs(pool, pairs: list[tuple[str, str, float, dict]], model_version: str) -> int:
    """Replace the review queue. Decided pairs are never touched; pending pairs that are no longer
    uncertain (the data or model changed) are removed."""
    with pool.connection() as conn, conn.transaction(), conn.cursor() as cur:
        cur.execute("DELETE FROM intel.duplicate_pairs WHERE status = 'PENDING'")
        for a, b, score, evidence in pairs:
            cur.execute(
                "INSERT INTO intel.duplicate_pairs (listing_a_id, listing_b_id, score, evidence, model_version) "
                "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (listing_a_id, listing_b_id) DO NOTHING",
                (a, b, round(score, 2), Jsonb(evidence), model_version))
    return len(pairs)
