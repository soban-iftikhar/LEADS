"""The matching pipeline: ads in, scored candidate pairs out."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from leads.dedup.blocking import candidate_pairs
from leads.dedup.cluster import canonical, cluster
from leads.dedup.compare import FIELDS, TfIdf, compare
from leads.dedup.fs import PLAUSIBLE_PRIOR, FSModel
from leads.dedup.model import Ad, identifiers

# Thresholds are posterior log2-odds (0 = 50/50, +4 = 94%, +6 = 98.5%, +10 = 99.9%). Chosen from the
# threshold sweep in evaluate.py (best F1 with group precision >= 85% on a separate synthetic draw;
# merges are reversible and every member keeps its own page). Retune once real pairs are labelled.
HI = 4.0    # merge automatically
LO = 0.0    # below this a pair counts as evidence AGAINST merging two groups; between LO and HI -> review


@dataclass
class Scored:
    ads: list[Ad]
    pairs: list[tuple[int, int]]
    levels: np.ndarray
    model: FSModel
    odds: np.ndarray
    blocking: dict[str, int] = field(default_factory=dict)
    seconds: dict[str, float] = field(default_factory=dict)
    used_default: bool = False

    @property
    def row(self) -> dict[tuple[int, int], int]:
        if "_row" not in self.__dict__:
            self.__dict__["_row"] = {p: r for r, p in enumerate(self.pairs)}
        return self.__dict__["_row"]

    @property
    def prob(self) -> np.ndarray:
        return 1 / (1 + np.exp2(-np.clip(self.odds, -60, 60)))

    def scores(self, skip: frozenset[str] = frozenset()) -> np.ndarray:
        return self.odds if not skip else self.model.logodds(self.levels, skip)

    def groups(self, hi: float = HI, lo: float = LO, skip: frozenset[str] = frozenset()) -> list[list[int]]:
        return cluster(len(self.ads), dict(zip(self.pairs, self.scores(skip).tolist(), strict=True)), hi, lo)

    def review_pairs(self, hi: float = HI, lo: float = LO) -> list[int]:
        """Rows of `pairs` that are plausible duplicates but not sure enough to merge."""
        return np.flatnonzero((self.odds >= lo) & (self.odds < hi)).tolist()


DEFAULT_MODEL = Path(__file__).with_name("default_model.json")


def default_model() -> FSModel | None:
    return FSModel.from_json(json.loads(DEFAULT_MODEL.read_text())) if DEFAULT_MODEL.exists() else None


def score(ads: list[Ad], model: FSModel | None = None, labels: dict[tuple[int, int], int] | None = None) -> Scored:
    t0 = time.perf_counter()
    for a in ads:
        if a.idents is None:
            a.idents = identifiers(a.text)
    pairs, found = candidate_pairs(ads)
    ordered = sorted(pairs)
    t1 = time.perf_counter()
    tfidf = TfIdf(ads)
    levels = np.full((len(ordered), len(FIELDS)), -1, dtype=np.int8)
    for r, (i, j) in enumerate(ordered):
        levels[r] = compare(ads[i], ads[j], tfidf.cosine(i, j))
    levels = levels.astype(int)
    t2 = time.perf_counter()
    fitted = model or FSModel()
    if model is None:
        y = None if labels is None else np.array([labels.get(p, 0) for p in ordered])
        fitted.fit(levels, y)
    fallback = False
    if model is None and labels is None and fitted.prior > PLAUSIBLE_PRIOR and (d := default_model()):
        fitted, fallback = d, True  # EM collapsed (too few real duplicates to learn from): use the trained defaults
    odds = fitted.logodds(levels)
    t3 = time.perf_counter()
    return Scored(ads, ordered, levels, fitted, odds, found,
                  {"blocking": t1 - t0, "compare": t2 - t1, "em+score": t3 - t2}, fallback)


def group_all(sc: Scored, hi: float = HI, lo: float = LO) -> list[tuple[int, list[int]]]:
    """(canonical index, members) for every group of two or more ads."""
    return [(canonical(g, sc.ads), g) for g in sc.groups(hi, lo) if len(g) > 1]
