"""Feature engineering for the price and hot models. Pure pandas, no I/O.

Leakage rule for the hot model: every feature of a snapshot taken on day s uses only
what was known on day s (price as it was then, changes before s, area exits before s).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

MARLA_SQFT = 225.0
HORIZON = pd.Timedelta(days=30)
MIN_AREA_SAMPLE = 5
EXPIRY_TOLERANCE = pd.Timedelta(days=2)
# The first exit-check runs work through a backlog of listings nobody checked for weeks,
# so their exit dates are late. Snapshots start only after this settling period.
LABEL_BURN_IN = pd.Timedelta(days=14)
# A snapshot whose outcome is unknown for more than this share of its listings is dropped
# whole: keeping only the resolved ones would keep exits and lose survivors (biased labels).
MAX_UNKNOWN_SHARE = 0.10


def observed_until(listings: pd.DataFrame) -> pd.Timestamp | None:
    """Time up to which (almost) every still-active listing was confirmed alive. Using the
    newest check instead would let the last snapshots count only exits."""
    active = pd.to_datetime(listings.loc[listings["status"] == "active", "last_checked_at"], utc=True).dropna()
    if active.empty:
        return pd.to_datetime(listings["last_checked_at"], utc=True).max() if len(listings) else None
    return active.quantile(0.05)

# Pakistani listing language that moves price and speed. Flags, not free text: cheap,
# explainable in a viva, and robust to Urdu/English mixing in titles.
KEYWORDS = {
    "kw_urgent": r"urgent|need to sell|needs? cash|price reduced|reduced price",
    "kw_corner": r"\bcorner\b",
    "kw_park": r"park.?facing|facing park|near park",
    "kw_boulevard": r"boulevard|main road|double road|main avenue",
    "kw_installment": r"install?ment|easy plan|payment plan",
    "kw_negotiable": r"negotiable",
    "kw_possession": r"possession",
    "kw_new": r"brand new|newly built|new construction",
}

CATEGORICAL = ["category", "platform"]
# locality x category is the CMA's own grouping; encoding it lets the trees start from the
# area price and spend their splits on what differs within an area.
TARGET_ENCODED = ["locality_id", "region_id", "area_key"]
STATIC_NUMERIC = ["log_marla", "bedrooms", "bathrooms", "built_year", "is_furnished", "is_verified",
                  "is_featured", "is_agency", "has_location", "n_images", "n_amenities", "log_desc_len",
                  *KEYWORDS]
PRICE_FEATURES = CATEGORICAL + TARGET_ENCODED + STATIC_NUMERIC
HOT_FEATURES = PRICE_FEATURES + ["log_ppm", "area_deviation", "age_days", "n_price_changes", "price_drop_pct",
                                 "area_supply", "area_exit_rate_prev30"]


def prepare(listings: pd.DataFrame) -> pd.DataFrame:
    df = listings.copy()
    for col in ("first_seen", "last_checked_at", "exited_at", "portal_expires_at"):
        df[col] = pd.to_datetime(df[col], utc=True)
    df["marla"] = df["size_sqft"] / MARLA_SQFT
    df = df[(df["marla"] >= 0.5) & (df["marla"] <= 400)].copy()
    df["log_marla"] = np.log(df["marla"])
    df["log_desc_len"] = np.log1p(df["desc_len"].astype(float))
    for col in ("is_furnished", "is_verified", "is_featured", "is_agency", "has_location"):
        df[col] = df[col].map({True: 1.0, False: 0.0}).astype(float)
    for col in ("bedrooms", "bathrooms", "built_year"):
        df[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
    df.loc[(df["built_year"] < 1950) | (df["built_year"] > 2035), "built_year"] = np.nan
    text = df["text"].fillna("")
    for name, pattern in KEYWORDS.items():
        df[name] = text.str.contains(pattern, regex=True).astype(float)
    for col in CATEGORICAL + ["locality_id", "region_id"]:
        df[col] = df[col].fillna("none").astype(str)
    df["area_key"] = df["locality_id"] + "|" + df["category"]
    df["cluster_key"] = df["cluster_id"].fillna(df["id"])
    return df.reset_index(drop=True)


def initial_price(df: pd.DataFrame, prices: pd.DataFrame) -> pd.Series:
    """Asking price when the listing first appeared (before any recorded change)."""
    if prices.empty:
        return df["price_now"]
    first_old = prices.dropna(subset=["old_price"]).groupby("source_row_id")["old_price"].first()
    return df["source_row_id"].map(first_old).fillna(df["price_now"])


def price_on(df: pd.DataFrame, prices: pd.DataFrame, day: pd.Timestamp, initial: pd.Series) -> tuple[pd.Series, pd.Series]:
    """(asking price on `day`, number of price changes up to `day`) per listing."""
    if prices.empty:
        return initial, pd.Series(0.0, index=df.index)
    known = prices[prices["at"] <= day].dropna(subset=["new_price"])
    last = known.groupby("source_row_id")["new_price"].last()
    count = known.groupby("source_row_id").size()
    return (df["source_row_id"].map(last).fillna(initial),
            df["source_row_id"].map(count).fillna(0).astype(float))


def price_frame(listings: pd.DataFrame, prices: pd.DataFrame) -> pd.DataFrame:
    """One row per cross-portal cluster, target = log PKR per marla at first listing."""
    df = prepare(listings)
    df["price0"] = initial_price(df, prices)
    df["target"] = np.log(df["price0"] / df["marla"])
    df = df[np.isfinite(df["target"])]
    df = df.sort_values("last_checked_at").drop_duplicates("cluster_key", keep="last")
    return df.sort_values("first_seen").reset_index(drop=True)


def _area_stats(active: pd.DataFrame) -> pd.DataFrame:
    g = active.groupby(["locality_id", "category"])["log_ppm"]
    stats = pd.DataFrame({"area_median": g.median(), "area_supply": g.size().astype(float)})
    stats.loc[stats["area_supply"] < MIN_AREA_SAMPLE, "area_median"] = np.nan
    return stats


def snapshot(df: pd.DataFrame, prices: pd.DataFrame, day: pd.Timestamp, initial: pd.Series,
             labels_since: pd.Timestamp | None, *, labelled: bool) -> pd.DataFrame:
    """Listings on the market on `day` with features as of `day`.

    labelled=True adds `y` (exited within 30 days after `day`) and keeps only rows whose
    outcome is known: exited in the window, or confirmed alive at day+30. Exits at the
    portal's own expiry date are dropped (expired, not sold). labelled=False is scoring.
    """
    on = (df["first_seen"] <= day) & (df["exited_at"].isna() | (df["exited_at"] > day))
    if labelled:
        on &= df["last_checked_at"].ge(day) | df["exited_at"].notna()
    else:
        on &= df["status"].eq("active")
    s = df[on].copy()
    price, changes = price_on(s, prices, day, initial[on])
    s["log_ppm"] = np.log(price / s["marla"])
    s["n_price_changes"] = changes
    s["price_drop_pct"] = (price / initial[on] - 1.0) * 100.0
    s["age_days"] = (day - s["first_seen"]).dt.total_seconds() / 86400.0
    s = s.sort_values("last_checked_at").drop_duplicates("cluster_key", keep="last")

    stats = _area_stats(s)
    s = s.join(stats, on=["locality_id", "category"])
    s["area_deviation"] = s["log_ppm"] - s["area_median"]

    # Area exit rate over the previous 30 days: only once exits were being tracked then.
    prev = day - HORIZON
    if labels_since is not None and prev >= labels_since:
        was_on = df[(df["first_seen"] <= prev) & (df["exited_at"].isna() | (df["exited_at"] > prev))]
        left = was_on["exited_at"].between(prev, day, inclusive="right")
        rate = left.groupby([was_on["locality_id"], was_on["category"]]).mean()
        s["area_exit_rate_prev30"] = [rate.get((a, c), np.nan) for a, c in zip(s["locality_id"], s["category"], strict=False)]
    else:
        s["area_exit_rate_prev30"] = np.nan

    s["snapshot"] = day
    if labelled:
        end = day + HORIZON
        exited_in = s["exited_at"].notna() & (s["exited_at"] <= end)
        expired = s["portal_expires_at"].notna() & ((s["exited_at"] - s["portal_expires_at"]).abs() <= EXPIRY_TOLERANCE)
        known_alive = s["last_checked_at"] >= end
        keep = (exited_in & ~expired) | (~exited_in & known_alive)
        unknown_share = float((~exited_in & ~known_alive).mean()) if len(s) else 0.0
        if unknown_share > MAX_UNKNOWN_SHARE:
            return s.iloc[0:0].assign(y=pd.Series(dtype=int))
        s = s[keep].copy()
        s["y"] = exited_in[s.index].astype(int)
    return s.reset_index(drop=True)


def hot_frame(listings: pd.DataFrame, prices: pd.DataFrame, labels_since: pd.Timestamp | None,
              data_end: pd.Timestamp, step_days: int = 7) -> pd.DataFrame:
    """Weekly labelled snapshots from the start of exit tracking to the last day whose
    30-day outcome is already known."""
    if labels_since is None:
        return pd.DataFrame()
    df = prepare(listings)
    initial = initial_price(df, prices)
    days = pd.date_range(labels_since.normalize() + LABEL_BURN_IN, data_end - HORIZON, freq=f"{step_days}D")
    frames = [snapshot(df, prices, d, initial, labels_since, labelled=True) for d in days]
    frames = [f for f in frames if len(f)]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
