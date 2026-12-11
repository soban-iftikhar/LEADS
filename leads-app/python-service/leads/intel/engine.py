"""Market intelligence engine (Module 2): pure computation, no I/O.

For each day D, the market for an area is every sale listing that was on the market at
any point in the 30 days ending on D (rolling window). Per (locality, category, size
band) the engine:

1. converts each listing to PKR per marla (1 marla = 225 sqft, as the dashboard uses);
2. drops impossible values (parse errors such as rent tagged as sale, or a price in lac
   stored as PKR) with fixed sanity bounds;
3. collapses cross-portal duplicates: one listing per dedupe cluster, the most recently
   seen one, so a home posted on four portals counts once;
4. removes statistical outliers with the modified z-score (median absolute deviation),
   which, unlike mean/stddev, a handful of absurd prices cannot drag;
5. takes the median of what is left as the baseline, if at least MIN_SAMPLE remain.

Each active listing is then compared with its baseline: <= 85% of the median is a
"below_market" opportunity (SPEC: flag >= 15% under the sector baseline). When a size
band is too thin, the locality-wide baseline across all sizes is used instead and the
signal says so (basis="locality"). Implausible prices (under 50% or over
250% of the median) are labelled "suspect", never "below_market": a home at a third of
the area price is almost always bad data.

Complexity: O(n log n) per day (grouping is linear, medians sort each group).
"""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta

MARLA_SQFT = 225.0
WINDOW_DAYS = 30
MIN_SAMPLE = 5
BELOW_MARKET_RATIO = 0.85
ABOVE_MARKET_RATIO = 1.15
OUTLIER_Z = 3.5
# Asking under half or over 2.5x the area median is implausible for a real home: almost
# always a wrong unit, a wrong locality or a placeholder price. Labelled "suspect".
# (Baseline outlier removal is stricter, MAD-based; that only protects the median.)
SUSPECT_RATIO = (0.5, 2.5)
# PKR per marla outside this range is a parse error, not a price (cheapest rural plots
# are well above 50k/marla; the dearest commercial marla is below 20 crore).
PER_MARLA_BOUNDS = (50_000.0, 200_000_000.0)
MARLA_BOUNDS = (1.0, 400.0)

# master.listings.category (portal vocabulary) -> dashboard category
CATEGORIES = {"house": "HOUSE", "residential_plot": "PLOT"}
# Must match SIZE_BANDS in src/lib/admin/market.ts (value, min marla, max marla).
SIZE_BANDS = (("5", 4.0, 6.0), ("10", 8.0, 12.0), ("20", 18.0, 22.0))
ALL_SIZES = "all"


@dataclass(frozen=True, slots=True)
class ListingRow:
    id: str
    locality_id: str
    category: str  # portal vocabulary: house | residential_plot | ...
    price_pkr: int
    size_sqft: float
    on_market_from: date
    on_market_to: date | None  # None while still active
    seen_at: date  # last time a crawl saw it; picks the current copy within a cluster
    active: bool
    cluster_id: str | None = None


@dataclass(frozen=True, slots=True)
class Baseline:
    median: float
    sample_size: int
    p25: float
    p75: float
    outliers_removed: int


@dataclass(frozen=True, slots=True)
class Snapshot:
    locality_id: str
    category: str  # HOUSE | PLOT
    size_band: str
    day: date
    median_per_marla: float
    listings: int


@dataclass(frozen=True, slots=True)
class PriceSignal:
    listing_id: str
    locality_id: str
    category: str
    size_band: str  # band used, or "all" when the locality-wide baseline was used
    price_per_marla: float
    baseline_per_marla: float
    deviation_pct: float  # (price / baseline - 1) * 100; negative = cheaper than the area
    label: str  # below_market | fair | above_market | suspect
    confidence: str  # high | medium | low
    sample_size: int
    day: date


GroupKey = tuple[str, str, str]  # (locality_id, dashboard category, size band | "all")


def marla(row: ListingRow) -> float:
    return row.size_sqft / MARLA_SQFT


def size_band(marlas: float) -> str | None:
    for value, lo, hi in SIZE_BANDS:
        if lo <= marlas <= hi:
            return value
    return None


def per_marla(row: ListingRow) -> float | None:
    """PKR per marla, or None when the row cannot be a real asking price."""
    if row.price_pkr <= 0 or row.size_sqft <= 0:
        return None
    m = marla(row)
    if not MARLA_BOUNDS[0] <= m <= MARLA_BOUNDS[1]:
        return None
    ppm = row.price_pkr / m
    return ppm if PER_MARLA_BOUNDS[0] <= ppm <= PER_MARLA_BOUNDS[1] else None


def on_market(row: ListingRow, day: date, window_days: int = WINDOW_DAYS) -> bool:
    """True if the listing was on the market at any time in (day - window, day]."""
    start = day - timedelta(days=window_days - 1)
    ends = row.on_market_to if row.on_market_to is not None else day
    return row.on_market_from <= day and ends >= start


def dedupe(rows: Iterable[ListingRow]) -> list[ListingRow]:
    """One row per cross-portal cluster: the most recently seen copy (current price)."""
    best: dict[str, ListingRow] = {}
    for r in rows:
        key = r.cluster_id or r.id
        cur = best.get(key)
        if cur is None or (r.seen_at, r.id) > (cur.seen_at, cur.id):
            best[key] = r
    return list(best.values())


def split_outliers(values: list[float], z: float = OUTLIER_Z) -> tuple[list[float], list[float]]:
    """(kept, removed) by modified z-score 0.6745 * |x - median| / MAD (Iglewicz & Hoaglin)."""
    if len(values) < 3:
        return list(values), []
    med = statistics.median(values)
    mad = statistics.median(abs(v - med) for v in values)
    if mad == 0:
        # More than half the prices are identical (one project's price list). Keep
        # anything within +-50% of it rather than dropping every other value.
        def keep(v: float) -> bool:
            return 0.5 * med <= v <= 1.5 * med
    else:
        def keep(v: float) -> bool:
            return 0.6745 * abs(v - med) / mad <= z
    kept, removed = [], []
    for v in values:
        (kept if keep(v) else removed).append(v)
    return kept, removed


def baseline_of(values: list[float], min_sample: int = MIN_SAMPLE) -> Baseline | None:
    kept, removed = split_outliers(values)
    if len(kept) < min_sample:
        return None
    q = statistics.quantiles(kept, n=4, method="inclusive")
    return Baseline(statistics.median(kept), len(kept), q[0], q[2], len(removed))


def _market_rows(rows: Iterable[ListingRow], day: date) -> list[tuple[ListingRow, float, str]]:
    """Deduped rows on the market on `day` with (row, per marla, dashboard category)."""
    out = []
    for r in dedupe(r for r in rows if r.category in CATEGORIES and on_market(r, day)):
        ppm = per_marla(r)
        if ppm is not None:
            out.append((r, ppm, CATEGORIES[r.category]))
    return out


def compute_baselines(rows: Iterable[ListingRow], day: date, min_sample: int = MIN_SAMPLE) -> dict[GroupKey, Baseline]:
    """Baselines per (locality, category, band) and per (locality, category, "all")."""
    groups: dict[GroupKey, list[float]] = defaultdict(list)
    for r, ppm, cat in _market_rows(rows, day):
        groups[(r.locality_id, cat, ALL_SIZES)].append(ppm)
        band = size_band(marla(r))
        if band:
            groups[(r.locality_id, cat, band)].append(ppm)
    result = {}
    for key, values in groups.items():
        b = baseline_of(values, min_sample)
        if b is not None:
            result[key] = b
    return result


def snapshots(baselines: dict[GroupKey, Baseline], day: date) -> list[Snapshot]:
    """Rows for intel.area_price_snapshots (size bands only; the dashboard has no "all")."""
    return sorted(
        (Snapshot(loc, cat, band, day, round(b.median, 2), b.sample_size)
         for (loc, cat, band), b in baselines.items() if band != ALL_SIZES),
        key=lambda s: (s.locality_id, s.category, s.size_band),
    )


def _confidence(n: int) -> str:
    return "high" if n >= 25 else "medium" if n >= 10 else "low"


def price_signals(rows: Iterable[ListingRow], day: date, baselines: dict[GroupKey, Baseline]) -> list[PriceSignal]:
    """One signal per active listing that has a baseline (band first, then locality-wide)."""
    signals = []
    for r, ppm, cat in _market_rows(rows, day):
        if not r.active:
            continue
        band = size_band(marla(r))
        key = (r.locality_id, cat, band) if band and (r.locality_id, cat, band) in baselines \
            else (r.locality_id, cat, ALL_SIZES)
        base = baselines.get(key)
        if base is None:
            continue
        ratio = ppm / base.median
        if not SUSPECT_RATIO[0] <= ratio <= SUSPECT_RATIO[1]:
            label = "suspect"
        elif ratio <= BELOW_MARKET_RATIO:
            label = "below_market"
        elif ratio >= ABOVE_MARKET_RATIO:
            label = "above_market"
        else:
            label = "fair"
        confidence = _confidence(base.sample_size)
        if key[2] == ALL_SIZES and confidence == "high":
            confidence = "medium"  # mixed sizes: per-marla price varies with plot size
        signals.append(PriceSignal(r.id, r.locality_id, cat, key[2], round(ppm, 2), round(base.median, 2),
                                   round((ratio - 1) * 100, 2), label, confidence, base.sample_size, day))
    return signals


def run_day(rows: list[ListingRow], day: date, min_sample: int = MIN_SAMPLE) -> tuple[list[Snapshot], list[PriceSignal]]:
    baselines = compute_baselines(rows, day, min_sample)
    return snapshots(baselines, day), price_signals(rows, day, baselines)
