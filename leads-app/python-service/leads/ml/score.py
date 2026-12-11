"""Scores active listings with the promoted models into intel.listing_predictions.

Only promoted models are used. With no promoted hot model, exit_prob_30d and hot_label
stay NULL and the UI shows "not enough evidence yet", never a made-up hot badge.
"""

from __future__ import annotations

import logging
from pathlib import Path

import numpy as np
import pandas as pd

from leads.ml import dataset, features, registry

log = logging.getLogger(__name__)


def predictions(listings: pd.DataFrame, prices: pd.DataFrame, tracking_started, price_model, hot_model,
                today: pd.Timestamp) -> pd.DataFrame:
    df = features.prepare(listings)
    initial = features.initial_price(df, prices)
    snap = features.snapshot(df, prices, today, initial, tracking_started, labelled=False)
    if snap.empty:
        return snap
    out = pd.DataFrame({"master_listing_id": snap["id"]})
    ppm_now = np.exp(snap["log_ppm"])
    if price_model is not None:
        fair = price_model.predict(snap)
        out["predicted_price_pkr"] = (fair["fair"] * snap["marla"]).round()
        out["price_low_pkr"] = (fair["low"] * snap["marla"]).round()
        out["price_high_pkr"] = (fair["high"] * snap["marla"]).round()
        out["price_deviation_pct"] = ((ppm_now / fair["fair"] - 1) * 100).round(2)
    if hot_model is not None:
        hot = hot_model.predict(snap)
        out["exit_prob_30d"] = hot["exit_prob_30d"].round(4)
        out["hot_label"] = hot["hot_label"]
    return out


_COLUMNS = ["master_listing_id", "predicted_price_pkr", "price_low_pkr", "price_high_pkr", "price_deviation_pct",
            "exit_prob_30d", "hot_label", "price_model_version", "hot_model_version"]


def run(pool, model_dir: Path) -> int:
    price_model, price_meta = registry.load(model_dir, "price")
    hot_model, hot_meta = registry.load(model_dir, "hot")
    if price_model is None and hot_model is None:
        log.info("ml score: no promoted model yet, nothing to score")
        return 0
    listings, prices, started = dataset.load(pool)
    out = predictions(listings, prices, started, price_model, hot_model, pd.Timestamp.now(tz="UTC"))
    out["price_model_version"] = price_meta["version"] if price_meta else None
    out["hot_model_version"] = hot_meta["version"] if hot_meta else None
    out = out.reindex(columns=_COLUMNS)
    for col in ("predicted_price_pkr", "price_low_pkr", "price_high_pkr"):
        out[col] = out[col].round().astype("Int64")  # BIGINT columns: no "123.0"
    out = out.astype(object).where(out.notna(), None)
    with pool.connection() as conn, conn.transaction():
        conn.execute("DELETE FROM intel.listing_predictions")
        with conn.cursor().copy(f"COPY intel.listing_predictions ({', '.join(_COLUMNS)}) FROM STDIN") as cp:
            for row in out.itertuples(index=False):
                cp.write_row(row)
    return len(out)
