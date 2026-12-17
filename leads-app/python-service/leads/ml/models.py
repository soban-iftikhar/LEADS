"""Price model and hot model: training, time-based evaluation, promotion gates.

Both are evaluated the only honest way for market data: train on the past, test on a
later period the model never saw. A model is promoted (used in production) only if it
beats a simple baseline on that later period by the gates below; otherwise LEADS shows
no prediction instead of a confident-looking guess.

Price model: gradient-boosted trees on log PKR per marla, plus 10th/90th percentile
models for a fair price range. Baseline: the area median (what the CMA engine shows).

Hot model: P(listing leaves the market within 30 days | everything known today),
calibrated with isotonic regression so "0.4" means 40% of such listings really left.
Baseline: the overall exit rate. "Hot" = the top HOT_SHARE of predictions; the report
shows how often hot listings really left, against everything else.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.frozen import FrozenEstimator
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.model_selection import KFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OrdinalEncoder, TargetEncoder

from leads.ml.features import CATEGORICAL, HOT_FEATURES, PRICE_FEATURES, TARGET_ENCODED

SEED = 42
TEST_SHARE = 0.25
HOT_SHARE = 0.10   # top 10% of predictions are "Hot"
WARM_SHARE = 0.30  # next 20% are "Warm"

PRICE_GATE = {"min_test": 200, "max_mdape": 0.25, "must_beat_baseline": True}
HOT_GATE = {"min_test": 300, "min_positives": 50, "min_auc": 0.60, "min_top_lift": 1.5, "max_ece": 0.08}


class DropEmptyColumns(TransformerMixin, BaseEstimator):
    """Drops columns that were entirely missing at fit time (e.g. built_year when no portal
    in the data sends it); tree binning cannot handle an all-NaN column. The first `keep`
    columns (the categorical ones) are never dropped, so their indices stay valid."""

    def __init__(self, keep: int = 0):
        self.keep = keep

    def fit(self, X, y=None):
        X = np.asarray(X, dtype=float)
        empty = np.isnan(X).all(axis=0)
        empty[: self.keep] = False
        self.columns_ = np.flatnonzero(~empty)
        return self

    def transform(self, X):
        return np.asarray(X, dtype=float)[:, self.columns_]


def _pipeline(features: list[str], estimator, target_type: str) -> Pipeline:
    numeric = [f for f in features if f not in CATEGORICAL + TARGET_ENCODED]
    pre = ColumnTransformer(
        [("cat", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1, encoded_missing_value=-1), CATEGORICAL),
         ("te", TargetEncoder(target_type=target_type, cv=KFold(5, shuffle=True, random_state=SEED)), TARGET_ENCODED),
         ("num", "passthrough", numeric)],
        verbose_feature_names_out=False,
    )
    estimator.set_params(categorical_features=list(range(len(CATEGORICAL))))
    return Pipeline([("pre", pre), ("drop_empty", DropEmptyColumns(keep=len(CATEGORICAL))), ("model", estimator)])


def time_split(df: pd.DataFrame, time_col: str, gap: pd.Timedelta = pd.Timedelta(0)) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp]:
    """Last TEST_SHARE of time is test. Train rows must end `gap` before it (labels resolved)."""
    t = df[time_col].quantile(1 - TEST_SHARE)
    return df[df[time_col] + gap <= t], df[df[time_col] > t], t


# ----------------------------------------------------------------- price model

def _log_baseline(train: pd.DataFrame, rows: pd.DataFrame) -> np.ndarray:
    """Log PKR/marla of the area median (then region, then everything): the CMA's own figure."""
    by_area = train.groupby(["locality_id", "category"])["target"].median()
    by_region = train.groupby(["region_id", "category"])["target"].median()
    overall = float(train["target"].median())
    return np.array([by_area.get((a, c), by_region.get((r, c), overall))
                     for a, r, c in zip(rows["locality_id"], rows["region_id"], rows["category"], strict=False)], dtype=float)


@dataclass
class PriceModel:
    """Fair price per marla: a blend of the trees and the area median, with a calibrated range.

    * Blend: `w` is how much of the trees we trust over the plain area median. It is chosen on
      a slice of the training period the trees never saw, so it can only help: when the trees
      add nothing, w goes to 0 and the prediction is the area median (never worse than the CMA).
    * Range: split-conformal. The relative errors of the blend on that same unseen slice give
      the 10th and 90th percentile, so "80% range" is a measured property, not a model output
      (the report checks it on a later test period).
    """
    median: Pipeline
    w: float
    lo_offset: float  # log(actual / fair) at the 10th percentile of calibration errors (<= 0)
    hi_offset: float  # ... at the 90th percentile (>= 0)
    reference: pd.DataFrame  # the training rows the area medians are taken from

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        """PKR per marla: fair (median), low (P10), high (P90)."""
        trees = self.median.predict(X[PRICE_FEATURES])
        # The trees are only trusted in areas they have learned (see the new-area check in the
        # report); a thin or unseen area gets the plain area median instead.
        known = X["locality_id"].map(self.reference["locality_id"].value_counts()).fillna(0).to_numpy() >= MIN_AREA_TRAIN
        w = np.where(known, self.w, 0.0)
        fair = np.exp(w * trees + (1 - w) * _log_baseline(self.reference, X))
        return pd.DataFrame({"fair": fair, "low": fair * np.exp(min(self.lo_offset, 0.0)),
                             "high": fair * np.exp(max(self.hi_offset, 0.0))}, index=X.index)


MIN_AREA_TRAIN = 10  # listings an area needs in the training data before the trees are trusted there
CALIBRATION_SHARE = 0.20  # the latest slice of the training period; only used to size w and the range
BLEND_GRID = np.linspace(0, 1, 11)
_KEEP = ["locality_id", "region_id", "category", "target"]


def _fit_median(train: pd.DataFrame) -> Pipeline:
    est = HistGradientBoostingRegressor(loss="absolute_error", max_iter=300, learning_rate=0.05,
                                        l2_regularization=2.0, min_samples_leaf=25, random_state=SEED)
    return _pipeline(PRICE_FEATURES, est, "continuous").fit(train[PRICE_FEATURES], train["target"])


def _fit_price(train: pd.DataFrame, shuffle: bool = False) -> PriceModel:
    """`shuffle`: the calibration slice is drawn at random instead of being the latest listings
    (used when the data has no real time spread, see train_price)."""
    ordered = train.sample(frac=1, random_state=SEED) if shuffle else train.sort_values("first_seen")
    cut = int(len(ordered) * (1 - CALIBRATION_SHARE))
    fit, cal = ordered.iloc[:cut], ordered.iloc[cut:]
    trees, base = _fit_median(fit).predict(cal[PRICE_FEATURES]), _log_baseline(fit, cal)
    actual = cal["target"].to_numpy()
    # median absolute % error of each blend on data the trees never saw
    w = float(min(BLEND_GRID, key=lambda x: np.median(np.abs(np.exp(x * trees + (1 - x) * base - actual) - 1))))
    resid = actual - (w * trees + (1 - w) * base)  # log(actual / fair)
    lo, hi = np.quantile(resid, [0.10, 0.90])
    # the shipped model sees every listing; w and the range were sized on the held-out slice
    return PriceModel(_fit_median(ordered), w, float(lo), float(hi), ordered[_KEEP].copy())


def _area_baseline(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
    """What the CMA shows: median log PKR/marla of the area (then region, then all)."""
    by_area = train.groupby(["locality_id", "category"])["target"].median()
    by_region = train.groupby(["region_id", "category"])["target"].median()
    overall = train["target"].median()
    out = []
    for a, r, c in zip(test["locality_id"], test["region_id"], test["category"], strict=False):
        out.append(by_area.get((a, c), by_region.get((r, c), overall)))
    return np.exp(np.array(out, dtype=float))


def _ape_stats(actual: np.ndarray, pred: np.ndarray) -> dict:
    ape = np.abs(pred / actual - 1)
    return {"mdape": float(np.median(ape)), "mape": float(np.mean(ape)),
            "within_10pct": float(np.mean(ape <= 0.10)), "within_20pct": float(np.mean(ape <= 0.20))}


MIN_WEEKS_FOR_TIME_SPLIT = 4  # a "later period" test is only meaningful with this many weeks that each hold real data
CV_FOLDS = 5


def effective_weeks(df: pd.DataFrame) -> int:
    """Weeks that each hold at least 5% of the listings. A few stray old ads do not make history."""
    share = df["first_seen"].dt.tz_localize(None).dt.to_period("W").value_counts(normalize=True)
    return int((share >= 0.05).sum())


def _price_eval_time(df: pd.DataFrame) -> tuple[dict, dict]:
    train, test, cut = time_split(df, "first_seen")
    model = _fit_price(train)
    pred = model.predict(test)
    return ({"protocol": "time split: trained on earlier listings, tested on a later period",
             "train": len(train), "test": len(test), "test_from": str(cut.date()), "blend_weight_on_trees": model.w},
            {"actual": np.exp(test["target"].to_numpy()), "pred": pred, "base": np.exp(_log_baseline(train, test)), "frame": test})


def _price_eval_cv(df: pd.DataFrame) -> tuple[dict, dict]:
    """Out-of-fold predictions: every listing is predicted by a model that never saw it nor its
    duplicates (folds are grouped by cross-portal cluster). Used while the data has no time spread."""
    from sklearn.model_selection import GroupKFold

    groups = df["cluster_key"] if "cluster_key" in df else df["id"]
    preds, bases, order, weights = [], [], [], []
    for tr, te in GroupKFold(CV_FOLDS).split(df, groups=groups):
        train, test = df.iloc[tr], df.iloc[te]
        model = _fit_price(train, shuffle=True)
        preds.append(model.predict(test))
        bases.append(np.exp(_log_baseline(train, test)))
        order.append(test.index)
        weights.append(model.w)
    idx = np.concatenate([o.to_numpy() for o in order])
    frame = df.loc[idx]
    return ({"protocol": f"{CV_FOLDS}-fold cross-validation grouped by duplicate cluster "
                         "(too little time history for a later-period test)",
             "train": int(len(df) * (CV_FOLDS - 1) / CV_FOLDS), "test": len(df), "test_from": None,
             "blend_weight_on_trees": float(np.mean(weights))},
            {"actual": np.exp(frame["target"].to_numpy()), "pred": pd.concat(preds).loc[idx], "base": np.concatenate(bases), "frame": frame})


def _new_area_check(df: pd.DataFrame) -> dict:
    """The hard case, reported next to the main result and not used by the gate: listings in
    areas the model never saw (folds are whole areas). Shows how the model behaves on a new area."""
    from sklearn.model_selection import GroupKFold

    actual, fair, base = [], [], []
    for tr, te in GroupKFold(CV_FOLDS).split(df, groups=df["locality_id"]):
        train, test = df.iloc[tr], df.iloc[te]
        fair.append(_fit_price(train, shuffle=True).predict(test)["fair"].to_numpy())
        base.append(np.exp(_log_baseline(train, test)))
        actual.append(np.exp(test["target"].to_numpy()))
    a = np.concatenate(actual)
    return {"model": _ape_stats(a, np.concatenate(fair)), "baseline_area_median": _ape_stats(a, np.concatenate(base))}


def train_price(df: pd.DataFrame) -> tuple[PriceModel | None, dict]:
    metrics: dict = {"rows": len(df)}
    if len(df) < 300:
        metrics["gate"] = {"passed": False, "reasons": [f"not enough data: {len(df)} listings"]}
        return None, metrics
    weeks = effective_weeks(df)
    info, ev = (_price_eval_time(df) if weeks >= MIN_WEEKS_FOR_TIME_SPLIT else _price_eval_cv(df))
    metrics |= info | {"weeks_of_history": int(weeks)}
    actual, pred, frame = ev["actual"], ev["pred"], ev["frame"]
    metrics["model"] = _ape_stats(actual, pred["fair"].to_numpy()) | {"blend_weight_on_trees": info["blend_weight_on_trees"]}
    metrics["baseline_area_median"] = _ape_stats(actual, ev["base"])
    metrics["interval_80_coverage"] = float(np.mean((actual >= pred["low"].to_numpy()) & (actual <= pred["high"].to_numpy())))
    metrics["by_category"] = {
        c: _ape_stats(actual[m], pred["fair"].to_numpy()[m]) | {"n": int(m.sum())}
        for c in frame["category"].unique() if (m := (frame["category"] == c).to_numpy()).sum() >= 20
    }

    metrics["new_area_check"] = _new_area_check(df)
    reasons = []
    if metrics["test"] < PRICE_GATE["min_test"]:
        reasons.append(f"test set {metrics['test']} < {PRICE_GATE['min_test']}")
    if metrics["model"]["mdape"] > PRICE_GATE["max_mdape"]:
        reasons.append(f"median error {metrics['model']['mdape']:.1%} > {PRICE_GATE['max_mdape']:.0%}")
    if metrics["model"]["mdape"] > metrics["baseline_area_median"]["mdape"] * 1.0001:
        reasons.append("does not beat the area-median baseline")
    if abs(metrics["interval_80_coverage"] - 0.80) > 0.10:
        reasons.append(f"80% range holds {metrics['interval_80_coverage']:.0%} of the time, not within 10 points of 80%")
    metrics["gate"] = {"passed": not reasons, "reasons": reasons}

    # Promoted models are refitted on all data: the evaluation only decided whether to trust the method.
    return (_fit_price(df, shuffle=weeks < MIN_WEEKS_FOR_TIME_SPLIT) if not reasons else None), metrics


# ----------------------------------------------------------------- hot model

@dataclass
class HotModel:
    model: CalibratedClassifierCV
    hot_threshold: float
    warm_threshold: float

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        p = self.model.predict_proba(X[HOT_FEATURES])[:, 1]
        label = np.where(p >= self.hot_threshold, "hot", np.where(p >= self.warm_threshold, "warm", "cool"))
        return pd.DataFrame({"exit_prob_30d": p, "hot_label": label}, index=X.index)


def _fit_hot(train: pd.DataFrame) -> CalibratedClassifierCV:
    """Trees on 75% of the listings, isotonic calibration on the other 25%.

    The split is by listing, not by row: a listing appears in many weekly snapshots, and
    calibrating on listings the trees already saw makes the probabilities overconfident.
    """
    ids = train["id"].unique()
    rng = np.random.default_rng(SEED)
    cal_ids = set(rng.choice(ids, size=max(1, len(ids) // 4), replace=False))
    is_cal = train["id"].isin(cal_ids).to_numpy()
    fit, cal = train[~is_cal], train[is_cal]
    if fit["y"].nunique() < 2 or cal["y"].nunique() < 2:
        fit, cal = train, train
    est = HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, l2_regularization=1.0,
                                         min_samples_leaf=40, random_state=SEED)
    base = _pipeline(HOT_FEATURES, est, "binary").fit(fit[HOT_FEATURES], fit["y"])
    return CalibratedClassifierCV(FrozenEstimator(base), method="isotonic").fit(cal[HOT_FEATURES], cal["y"])


def _deciles(y: np.ndarray, p: np.ndarray) -> list[dict]:
    order = np.argsort(-p)
    out = []
    for i, idx in enumerate(np.array_split(order, 10)):
        if len(idx):
            out.append({"decile": i + 1, "n": len(idx), "predicted": float(p[idx].mean()), "actual": float(y[idx].mean())})
    return out


def _area_check(test: pd.DataFrame, p: np.ndarray, min_rows: int = 20) -> dict:
    """Are areas the model calls hot really the ones where listings leave faster?"""
    t = test.assign(p=p).groupby(["locality_id", "category"]).agg(n=("y", "size"), predicted=("p", "mean"), actual=("y", "mean"))
    t = t[t["n"] >= min_rows]
    if len(t) < 5:
        return {"areas": len(t), "note": "fewer than 5 areas with enough listings to compare"}
    q = max(1, len(t) // 5)
    top, bottom = t.nlargest(q, "predicted"), t.nsmallest(q, "predicted")
    return {"areas": len(t), "spearman": float(t["predicted"].corr(t["actual"], method="spearman")),
            "top_fifth_actual": float(top["actual"].mean()), "bottom_fifth_actual": float(bottom["actual"].mean())}


def train_hot(snaps: pd.DataFrame) -> tuple[HotModel | None, dict]:
    if snaps.empty:
        return None, {"rows": 0, "gate": {"passed": False, "reasons": [
            "no exit labels yet: run the exit tracker for at least 30-45 days first"]}}
    train, test, cut = time_split(snaps, "snapshot", gap=pd.Timedelta(days=30))
    metrics: dict = {"rows": len(snaps), "listings": int(snaps["id"].nunique()), "train": len(train), "test": len(test),
                     "test_from": str(cut.date()), "positives_test": int(test["y"].sum()) if len(test) else 0}
    if len(train) < 200 or train["y"].nunique() < 2 or len(test) < 50 or test["y"].nunique() < 2:
        metrics["gate"] = {"passed": False, "reasons": [
            f"not enough labelled history: {len(train)} train / {len(test)} test snapshots, "
            f"{int(snaps['y'].sum())} exits in total"]}
        return None, metrics

    model = _fit_hot(train)
    y = test["y"].to_numpy()
    p = model.predict_proba(test[HOT_FEATURES])[:, 1]
    base_rate = float(y.mean())
    hot_t, warm_t = float(np.quantile(p, 1 - HOT_SHARE)), float(np.quantile(p, 1 - WARM_SHARE))
    hot, cool = p >= hot_t, p < warm_t
    metrics.update({
        "base_exit_rate": base_rate,
        "auc": float(roc_auc_score(y, p)),
        "brier": float(brier_score_loss(y, p)),
        "brier_baseline": float(brier_score_loss(y, np.full_like(p, base_rate))),
        "calibration_gap": float(abs(p.mean() - base_rate)),
        "hot": {"n": int(hot.sum()), "actual_exit_rate": float(y[hot].mean()) if hot.any() else None,
                "lift": float(y[hot].mean() / base_rate) if hot.any() and base_rate else None,
                "share_of_all_exits_caught": float(y[hot].sum() / max(1, y.sum()))},
        "cool": {"n": int(cool.sum()), "actual_exit_rate": float(y[cool].mean()) if cool.any() else None},
        "deciles": (dec := _deciles(y, p)),
        # expected calibration error over deciles: how far "predicted 40%" is from what happened
        "ece": float(sum(d["n"] * abs(d["predicted"] - d["actual"]) for d in dec) / len(y)),
        "areas": _area_check(test, p),
    })
    g, reasons = HOT_GATE, []
    if len(test) < g["min_test"]:
        reasons.append(f"test set {len(test)} < {g['min_test']}")
    if metrics["positives_test"] < g["min_positives"]:
        reasons.append(f"only {metrics['positives_test']} exits in the test period (< {g['min_positives']})")
    if metrics["auc"] < g["min_auc"]:
        reasons.append(f"AUC {metrics['auc']:.3f} < {g['min_auc']}")
    if (metrics["hot"]["lift"] or 0) < g["min_top_lift"]:
        reasons.append(f"hot listings left only {metrics['hot']['lift'] or 0:.2f}x as often as average (< {g['min_top_lift']}x)")
    if metrics["ece"] > g["max_ece"]:
        reasons.append(f"probabilities off by {metrics['ece']:.1%} on average across deciles (> {g['max_ece']:.0%})")
    metrics["gate"] = {"passed": not reasons, "reasons": reasons}
    if reasons:
        return None, metrics

    final = _fit_hot(snaps)
    p_all = final.predict_proba(snaps[HOT_FEATURES])[:, 1]
    return HotModel(final, float(np.quantile(p_all, 1 - HOT_SHARE)), float(np.quantile(p_all, 1 - WARM_SHARE))), metrics
