"""Synthetic market shaped like the scraped data: per-area prices from the admin seed
(prisma/seed/admin/market.json), lognormal asking-price spread, cross-portal duplicates,
parse errors (lac stored as PKR, rent tagged as sale) and a few genuine bargains.
Ground truth is returned so tests can measure the engine, not just run it."""

from __future__ import annotations

import json
import random
import uuid
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

from leads.intel.engine import MARLA_SQFT, ListingRow

SEED = Path(__file__).resolve().parents[2] / "prisma" / "seed" / "admin" / "market.json"
LAC = 100_000


@dataclass
class SimMarket:
    rows: list[ListingRow]
    true_median: dict[tuple[str, str, str], float]  # (locality, category, band) -> PKR/marla
    bargains: set[str] = field(default_factory=set)
    errors: set[str] = field(default_factory=set)
    localities: dict[str, str] = field(default_factory=dict)  # id -> slug


def simulate(today: date, *, seed: int = 7, spread: float = 0.12, dup_rate: float = 0.10,
             error_rate: float = 0.02, bargain_rate: float = 0.02) -> SimMarket:
    rng = random.Random(seed)
    cfg = json.loads(SEED.read_text())
    types = {"house": cfg["types"]["house"], "residential_plot": cfg["types"]["plot"]}
    cat_name = {"house": "HOUSE", "residential_plot": "PLOT"}
    rows, truth, bargains, errors, locs = [], {}, set(), set(), {}

    for area in cfg["areas"]:
        loc = str(uuid.UUID(int=rng.getrandbits(128)))
        locs[loc] = area["slug"]
        for portal_cat, t in types.items():
            for band, b in cfg["bands"].items():
                center = area["price"] * LAC * t["price"] * b["price"]
                truth[(loc, cat_name[portal_cat], band)] = center
                count = max(3, round(area["homes"] * cfg["scale"] * t["homes"] * b["homes"]))
                for _ in range(count):
                    lid = str(uuid.UUID(int=rng.getrandbits(128)))
                    marlas = b["marla"] * rng.uniform(0.9, 1.1)
                    ppm = center * rng.lognormvariate(0, spread)
                    roll = rng.random()
                    if roll < error_rate:
                        ppm = ppm / LAC if rng.random() < 0.5 else ppm * 0.004  # lac-as-PKR / rent as sale
                        errors.add(lid)
                    elif roll < error_rate + bargain_rate:
                        ppm = center * rng.uniform(0.62, 0.78)
                        bargains.add(lid)
                    start = today - timedelta(days=rng.randint(0, 80))
                    active = rng.random() < 0.8
                    end = None if active else min(today, start + timedelta(days=rng.randint(3, 40)))
                    seen = today if active else end
                    cluster = str(uuid.UUID(int=rng.getrandbits(128))) if rng.random() < dup_rate else None
                    row = ListingRow(lid, loc, portal_cat, int(ppm * marlas), marlas * MARLA_SQFT,
                                     start, end, seen, active, cluster)
                    rows.append(row)
                    if cluster:  # same home re-posted on another portal, slightly different price
                        rows.append(ListingRow(str(uuid.UUID(int=rng.getrandbits(128))), loc, portal_cat,
                                               int(row.price_pkr * rng.uniform(0.97, 1.03)), row.size_sqft,
                                               start, end, seen - timedelta(days=1), active, cluster))
    return SimMarket(rows, truth, bargains, errors, locs)
