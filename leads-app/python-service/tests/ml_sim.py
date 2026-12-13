"""Synthetic portal history in the exact shape dataset.load() returns, with a known truth.

Used to prove the pipeline works and, more importantly, that it refuses to invent:
with signal=False exits are pure chance and the hot model must fail its gate.
Real results come only from `python -m leads.ml.train` on the real database.
"""

from __future__ import annotations

import uuid

import numpy as np
import pandas as pd

START = pd.Timestamp("2026-03-01", tz="UTC")


def simulate(*, days: int = 240, per_day: int = 45, tracking_day: int = 60, signal: bool = True,
             seed: int = 3) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp]:
    rng = np.random.default_rng(seed)
    n_areas = 40
    area_price = rng.lognormal(np.log(2.5e6), 0.5, n_areas)      # PKR per marla
    area_demand = rng.lognormal(0, 0.5, n_areas)                 # hidden: buyers per home
    end = START + pd.Timedelta(days=days)
    tracking = START + pd.Timedelta(days=tracking_day)

    rows, events = [], []
    n = days * per_day
    area = rng.integers(0, n_areas, n)
    cat = np.where(rng.random(n) < 0.6, "house", "residential_plot")
    marla = rng.choice([5, 7, 10, 20], n) * rng.uniform(0.95, 1.05, n)
    beds = np.where(cat == "house", np.clip(np.round(marla / 2.2 + rng.normal(0, 1, n)), 1, 8), np.nan)
    verified = rng.random(n) < 0.3
    corner = rng.random(n) < 0.12
    # true price: area x category x size discount x corner premium x beds
    true_ppm = area_price[area] * np.where(cat == "house", 1.0, 0.5) * marla ** -0.08 * np.where(corner, 1.10, 1.0) \
        * np.where(np.isnan(beds), 1.0, 1 + 0.02 * np.nan_to_num(beds))
    ask_ppm = true_ppm * rng.lognormal(0, 0.12, n)
    first_seen = START + pd.to_timedelta(rng.uniform(0, days, n), unit="D")

    if signal:  # cheaper than fair and higher-demand areas sell faster
        hazard = 0.012 * area_demand[area] * np.exp(-6 * np.log(ask_ppm / true_ppm)) * np.where(verified, 1.3, 1.0)
    else:
        hazard = np.full(n, 0.012)
    life = rng.exponential(1 / hazard)
    true_exit = first_seen + pd.to_timedelta(life, unit="D")

    for i in range(n):
        lid, src = str(uuid.UUID(int=int(rng.integers(0, 2**63)) << 64 | i)), str(uuid.uuid4())
        exit_at = true_exit[i]
        if exit_at >= end:
            status, exited, checked = "active", pd.NaT, end
        elif exit_at < tracking:  # left before we tracked exits: found late by the backlog
            status, exited = "exited", tracking + pd.Timedelta(days=float(rng.uniform(0, 10)))
            checked = exited
        else:
            status, exited = "exited", exit_at + pd.Timedelta(days=float(rng.uniform(0, 3)))  # 3-day recheck
            checked = exited
        price = ask_ppm[i] * marla[i]
        if rng.random() < 0.15 and first_seen[i] + pd.Timedelta(days=20) < min(end, exit_at):
            cut_at = first_seen[i] + pd.Timedelta(days=20)
            events.append({"source_row_id": src, "at": cut_at, "old_price": price, "new_price": price * 0.93})
            price_now = price * 0.93
        else:
            price_now = price
        rows.append({
            "id": lid, "platform": rng.choice(["zameen", "olx", "graana"]), "category": cat[i],
            "locality_id": f"loc-{area[i]}", "region_id": f"reg-{area[i] % 2}", "cluster_id": None, "source_row_id": src,
            "price_now": price_now, "size_sqft": marla[i] * 225, "bedrooms": beds[i], "bathrooms": beds[i],
            "built_year": np.nan, "is_furnished": None, "is_verified": bool(verified[i]), "is_featured": False,
            "is_agency": bool(rng.random() < 0.5), "has_location": True, "n_images": int(rng.integers(0, 20)),
            "n_amenities": int(rng.integers(0, 10)), "desc_len": int(rng.integers(50, 900)),
            "text": "corner plot near park" if corner[i] else "good house",
            "first_seen": first_seen[i], "last_checked_at": checked, "exited_at": exited, "status": status,
            "portal_expires_at": pd.NaT,
        })
    listings = pd.DataFrame(rows)
    prices = pd.DataFrame(events, columns=["source_row_id", "at", "old_price", "new_price"])
    return listings, prices, tracking
