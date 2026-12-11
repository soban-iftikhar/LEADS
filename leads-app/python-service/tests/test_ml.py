"""ML pipeline: leakage-safe features, gates that refuse noise, models that find real signal."""

import numpy as np
import pandas as pd
import pytest

from leads.ml import features, models
from tests.ml_sim import simulate


@pytest.fixture(scope="module")
def signal_data():
    return simulate(signal=True)


def _hot_frame(listings, prices, tracking):
    return features.hot_frame(listings, prices, tracking, features.observed_until(listings))


def test_snapshot_uses_price_known_on_that_day():
    listings, prices, tracking = simulate(days=90, per_day=10, seed=1)
    df = features.prepare(listings)
    initial = features.initial_price(df, prices)
    cut = prices.iloc[0]
    row = df.index[df["source_row_id"] == cut["source_row_id"]][0]
    before, _ = features.price_on(df.loc[[row]], prices, cut["at"] - pd.Timedelta(days=1), initial.loc[[row]])
    after, n = features.price_on(df.loc[[row]], prices, cut["at"], initial.loc[[row]])
    assert before.iloc[0] == pytest.approx(cut["old_price"]) and after.iloc[0] == pytest.approx(cut["new_price"])
    assert n.iloc[0] == 1


def test_labels_are_censored_and_burn_in_skips_backlog(signal_data):
    listings, prices, tracking = signal_data
    snaps = _hot_frame(listings, prices, tracking)
    assert snaps["snapshot"].min() >= tracking + features.LABEL_BURN_IN
    end = features.observed_until(listings)
    assert (snaps["snapshot"] + features.HORIZON <= end).all()
    # no snapshot is made of exits only (the censoring bias this guards against)
    assert snaps.groupby("snapshot")["y"].mean().max() < 0.6
    # a 0 label means confirmed alive 30 days later, never "unknown"
    zeros = snaps[snaps["y"] == 0]
    assert (zeros["last_checked_at"] >= zeros["snapshot"] + features.HORIZON).all()


def test_price_model_beats_area_median(signal_data):
    listings, prices, _ = signal_data
    model, m = models.train_price(features.price_frame(listings, prices))
    assert m["gate"]["passed"], m["gate"]
    assert m["model"]["mdape"] < m["baseline_area_median"]["mdape"]
    assert 0.65 <= m["interval_80_coverage"] <= 0.92
    assert model is not None


def test_hot_model_finds_real_signal(signal_data):
    listings, prices, tracking = signal_data
    model, m = models.train_hot(_hot_frame(listings, prices, tracking))
    assert m["gate"]["passed"], m["gate"]
    assert m["hot"]["lift"] >= 1.5 and m["auc"] >= 0.65
    assert m["areas"]["spearman"] > 0.3  # hot areas really had more exits
    assert m["hot"]["actual_exit_rate"] > m["cool"]["actual_exit_rate"]
    assert model is not None and 0 < model.warm_threshold < model.hot_threshold < 1


def test_hot_model_refuses_pure_noise():
    listings, prices, tracking = simulate(signal=False, seed=11)
    model, m = models.train_hot(_hot_frame(listings, prices, tracking))
    assert model is None and not m["gate"]["passed"]
    assert m["auc"] < 0.6


def test_no_exit_tracking_means_no_hot_model():
    listings, prices, _ = simulate(days=60, per_day=10)
    model, m = models.train_hot(features.hot_frame(listings, prices, None, listings["last_checked_at"].max()))
    assert model is None and "exit tracker" in m["gate"]["reasons"][0]


def test_too_little_data_is_refused():
    listings, prices, _ = simulate(days=20, per_day=5)
    model, m = models.train_price(features.price_frame(listings, prices))
    assert model is None and "not enough data" in m["gate"]["reasons"][0]


def test_keywords_and_bounds():
    df = pd.DataFrame([{"id": "a", "platform": "zameen", "category": "house", "locality_id": None, "region_id": None,
                        "cluster_id": None, "source_row_id": "s", "price_now": 1e7, "size_sqft": 2250.0, "bedrooms": 3,
                        "bathrooms": 3, "built_year": 1800, "is_furnished": None, "is_verified": True, "is_featured": False,
                        "is_agency": False, "has_location": False, "n_images": 3, "n_amenities": 0, "desc_len": 10,
                        "text": "urgent sale corner park facing", "first_seen": pd.Timestamp("2026-01-01", tz="UTC"),
                        "last_checked_at": pd.Timestamp("2026-01-02", tz="UTC"), "exited_at": pd.NaT,
                        "status": "active", "portal_expires_at": pd.NaT}])
    p = features.prepare(df)
    assert p.loc[0, ["kw_urgent", "kw_corner", "kw_park"]].tolist() == [1.0, 1.0, 1.0]
    assert np.isnan(p.loc[0, "built_year"]) and p.loc[0, "locality_id"] == "none"
