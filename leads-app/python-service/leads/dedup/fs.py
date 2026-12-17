"""Fellegi-Sunter scoring with parameters learned without labels (EM).

For a pair of ads, each field gives a level (compare.py). Two probabilities describe a level:
  m = P(level | the ads are the same property)
  u = P(level | the ads are different properties)
The evidence from one field is the log-likelihood ratio  w = log2(m / u): positive if the level
is more typical of duplicates, negative if more typical of different properties. Fields are
treated as independent, so a pair's score is the sum of its fields' weights, and Bayes' rule
turns that plus the prior duplicate rate into a probability.

Nobody has labelled our pairs, so m, u and the prior are estimated by EM on the candidate
pairs themselves: guess which pairs are duplicates, re-estimate m and u from that guess,
repeat until stable. A small Dirichlet smoothing term keeps a level that was never observed
from getting probability zero. When labelled pairs exist, `fit(labels=...)` uses them instead
of the guess, which is the supervised upper bound we compare EM against.

Known limit: fields are not truly independent (price and size move together), so the
probabilities are somewhat over-confident; evaluate.py measures calibration to show how much.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from leads.dedup.compare import FIELDS, MISSING, N_LEVELS

SMOOTH = 1.0
# Two ads that name different plot / street / flat numbers are different properties. EM alone
# cannot learn this: sibling units look like duplicates on every other field, so unsupervised
# training treats them as such. We therefore fix this one weight from domain knowledge instead
# of letting the data decide. (Not a hard veto, because an ad can contain a typo.)
CONTRADICTION_BITS = -25.0
# Constraints from how real listings behave (documented in the module docstring of match.py):
ORDINAL = ("price", "size", "geo", "text")  # weights must not decrease as agreement improves
SAME_PHONE_MAX_BITS = 4.0   # one agent lists dozens of different properties: same number is weak evidence
FAR_SIZE_BITS = -9.0        # sizes more than 10% apart: a property does not change size
MAX_PRIOR = 0.30   # in a real feed well under a third of candidate pairs are duplicates; above this EM has collapsed
PLAUSIBLE_PRIOR = 0.15
FLOOR = 1e-4


def _init() -> tuple[dict[str, np.ndarray], dict[str, np.ndarray], float]:
    """Starting guess that only encodes the direction: duplicates agree, others mostly do not."""
    m, u = {}, {}
    for f in FIELDS:
        k = N_LEVELS[f]
        if k == 2:
            m[f], u[f] = np.array([0.2, 0.8]), np.array([0.8, 0.2])
        else:  # duplicates favour the high levels, strangers the low ones
            ramp = 2.0 ** np.arange(k)
            m[f], u[f] = ramp / ramp.sum(), ramp[::-1] / ramp.sum()
    m["phone"], u["phone"] = np.array([0.35, 0.65]), np.array([0.999, 0.001])
    return m, u, 0.05


@dataclass
class FSModel:
    m: dict[str, np.ndarray] = field(default_factory=lambda: _init()[0])
    u: dict[str, np.ndarray] = field(default_factory=lambda: _init()[1])
    prior: float = _init()[2]
    iterations: int = 0

    def weights(self, f: str) -> np.ndarray:
        """log2(m/u) per level, then domain constraints (see CONSTRAINTS) that data alone cannot teach."""
        w = np.log2(self.m[f] / self.u[f])
        if f == "ident":
            w = w.copy()
            w[0] = min(w[0], CONTRADICTION_BITS)
        if f in ORDINAL:  # a closer match can never count for less than a looser one
            w = np.maximum.accumulate(w)
        if f == "phone":
            w = w.copy()
            w[1] = min(w[1], SAME_PHONE_MAX_BITS)
        if f == "size":
            w = w.copy()
            w[0] = min(w[0], FAR_SIZE_BITS)
        return w

    def llr(self, levels: np.ndarray, skip: frozenset[str] = frozenset()) -> np.ndarray:
        """Total log2 likelihood ratio per pair. levels: (n_pairs, n_fields) ints, -1 = missing."""
        total = np.zeros(len(levels))
        for c, f in enumerate(FIELDS):
            if f in skip:
                continue
            col = levels[:, c]
            ok = col != MISSING
            total[ok] += self.weights(f)[col[ok]]
        return total

    def logodds(self, levels: np.ndarray, skip: frozenset[str] = frozenset()) -> np.ndarray:
        """Posterior log2-odds of "same property": field evidence plus the prior. Unlike a
        probability it does not saturate at 1.0, so thresholds can still tell pairs apart."""
        return self.llr(levels, skip) + math.log2(self.prior / (1 - self.prior))

    def prob(self, levels: np.ndarray, skip: frozenset[str] = frozenset()) -> np.ndarray:
        return 1 / (1 + np.exp2(-np.clip(self.logodds(levels, skip), -60, 60)))

    def to_json(self) -> dict:
        return {"prior": self.prior, "m": {k: v.tolist() for k, v in self.m.items()},
                "u": {k: v.tolist() for k, v in self.u.items()}}

    @classmethod
    def from_json(cls, d: dict) -> FSModel:
        return cls(m={k: np.array(v) for k, v in d["m"].items()}, u={k: np.array(v) for k, v in d["u"].items()},
                   prior=d["prior"])

    def explain(self, row: np.ndarray) -> dict[str, float]:
        """Bits of evidence each field contributed to one pair: the 'why' behind a match."""
        return {f: round(float(self.weights(f)[row[c]]), 2)
                for c, f in enumerate(FIELDS) if row[c] != MISSING}

    def _mstep(self, levels: np.ndarray, g: np.ndarray) -> None:
        for c, f in enumerate(FIELDS):
            col, k = levels[:, c], N_LEVELS[f]
            ok = col != MISSING
            hot = np.eye(k)[col[ok]]
            m = (g[ok, None] * hot).sum(0) + SMOOTH
            u = ((1 - g[ok])[:, None] * hot).sum(0) + SMOOTH
            self.m[f] = np.clip(m / m.sum(), FLOOR, 1)
            self.u[f] = np.clip(u / u.sum(), FLOOR, 1)
        self.prior = float(np.clip(g.mean(), 1e-4, MAX_PRIOR))

    def fit(self, levels: np.ndarray, labels: np.ndarray | None = None, max_iter: int = 200,
            tol: float = 1e-5) -> FSModel:
        if len(levels) == 0:
            return self
        if labels is not None:
            self._mstep(levels, labels.astype(float))
            return self
        for it in range(max_iter):
            before = self.prior, {f: self.m[f].copy() for f in FIELDS}
            self._mstep(levels, self.prob(levels))
            self.iterations = it + 1
            delta = max(abs(self.prior - before[0]), max(np.abs(self.m[f] - before[1][f]).max() for f in FIELDS))
            if delta < tol:
                break
        return self
