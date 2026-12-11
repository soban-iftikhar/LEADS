"""ML end to end on Postgres: real SQL loaders -> train -> promote -> score -> intel.listing_predictions."""

import uuid

import pandas as pd

from leads.ml import registry, score, train
from tests.ml_sim import simulate


def _seed(pool, listings, prices, tracking):
    loc_ids = {k: str(uuid.uuid4()) for k in listings["locality_id"].unique()}
    reg_ids = {k: str(uuid.uuid4()) for k in listings["region_id"].unique()}
    with pool.connection() as conn, conn.transaction():
        conn.execute("TRUNCATE intel.listing_predictions")
        conn.execute("DELETE FROM config.localities WHERE slug LIKE 'mlsim-%'")
        conn.execute("DELETE FROM config.regions WHERE slug LIKE 'mlsim-%'")
        for rid in reg_ids.values():
            conn.execute("INSERT INTO config.regions (id, name, slug) VALUES (%s, %s, %s)", (rid, f"ML {rid[:6]}", f"mlsim-{rid[:8]}"))
        loc_region = listings.drop_duplicates("locality_id").set_index("locality_id")["region_id"]
        for k, lid in loc_ids.items():
            conn.execute("INSERT INTO config.localities (id, region_id, name, slug) VALUES (%s, %s, %s, %s)",
                         (lid, reg_ids[loc_region[k]], k, f"mlsim-{lid[:8]}"))
        with conn.cursor().copy(
            "COPY master.listings (id, platform, external_id, url, title, description, category, purpose, price_raw, "
            "price_pkr, size_raw, size_value, size_unit, size_sqft, city, locality, location_text, listed_at, "
            "listed_at_precision, scraped_at, first_seen_at, last_seen_at, last_checked_at, content_hash, bedrooms, "
            "bathrooms, is_verified, is_agency, latitude, longitude, locality_id, region_id, status, exited_at, "
            "source_row_id, source_schema) FROM STDIN"
        ) as cp:
            for r in listings.itertuples():
                beds = None if pd.isna(r.bedrooms) else int(r.bedrooms)
                cp.write_row((r.id, r.platform, r.id, f"https://x/{r.id}", r.text, "d" * r.desc_len, r.category, "sale", "x",
                              int(r.price_now), "x", r.size_sqft / 225, "marla", r.size_sqft, "Islamabad", "x", "x",
                              r.first_seen, "exact", r.first_seen, r.first_seen, r.last_checked_at, r.last_checked_at, "h",
                              beds, beds, r.is_verified, r.is_agency, 33.6, 73.0, loc_ids[r.locality_id],
                              reg_ids[r.region_id], r.status, None if pd.isna(r.exited_at) else r.exited_at,
                              r.source_row_id, r.platform))
        with conn.cursor().copy("COPY master.listing_events (platform, listing_id, type, old, new, at) FROM STDIN") as cp:
            for e in prices.itertuples():
                cp.write_row(("zameen", e.source_row_id, "PRICE_CHANGE", f'{{"price_pkr": "{e.old_price}"}}',
                              f'{{"price_pkr": "{e.new_price}"}}', e.at))
            cp.write_row(("zameen", str(uuid.uuid4()), "EXIT", None, None, tracking))


def test_train_promote_and_score(db, tmp_path):
    listings, prices, tracking = simulate(days=200, per_day=40)
    _seed(db, listings, prices, tracking)

    report = train.run(db, tmp_path / "models", promote=True, report_dir=tmp_path / "reports")
    assert report["price"]["gate"]["passed"], report["price"]["gate"]
    assert report["hot"]["gate"]["passed"], report["hot"]["gate"]
    assert set(report["promoted"]) == {"price", "hot"}
    md = next((tmp_path / "reports").glob("*.md")).read_text()
    assert "Hot model" in md and "PASSED" in md

    model, meta = registry.load(tmp_path / "models", "hot")
    assert model is not None and meta["metrics"]["auc"] > 0.6

    n = score.run(db, tmp_path / "models")
    active = int((listings["status"] == "active").sum())
    assert 0 < n <= active
    with db.connection() as conn:
        rows = conn.execute("SELECT hot_label, count(*), avg(exit_prob_30d)::float8 FROM intel.listing_predictions "
                            "GROUP BY 1 ORDER BY 3 DESC").fetchall()
        priced = conn.execute("SELECT count(*) FROM intel.listing_predictions WHERE predicted_price_pkr > 0 "
                              "AND price_low_pkr <= predicted_price_pkr AND predicted_price_pkr <= price_high_pkr").fetchone()[0]
    assert [r[0] for r in rows] == ["hot", "warm", "cool"]
    assert priced == n
