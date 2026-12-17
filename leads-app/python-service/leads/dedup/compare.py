"""Field-by-field comparison of two ads into discrete levels (Fellegi-Sunter inputs).

Each field maps to a small integer: 0 is the weakest agreement, the top level the strongest.
-1 means "cannot compare" (a value is missing): that field adds nothing to the score, so a
portal that does not publish a bedroom count or a map pin is not punished for it.
"""

from __future__ import annotations

import math
from collections import Counter

from leads.dedup.model import Ad, norm_text, tokens

FIELDS = ("phone", "price", "size", "geo", "beds", "baths", "locality", "ident", "text")
N_LEVELS = {"phone": 2, "price": 5, "size": 5, "geo": 4, "beds": 2, "baths": 2, "locality": 2, "ident": 2, "text": 5}
MISSING = -1

# upper bounds of each level, strongest first: price within 0.05% (equal) -> top level, within 1% -> next, ...
_REL_BANDS = {"price": (0.0005, 0.01, 0.05, 0.15), "size": (0.0005, 0.01, 0.05, 0.10)}
_GEO_BANDS_M = (50.0, 200.0, 600.0)
_TEXT_BANDS = (0.90, 0.70, 0.50, 0.30)
MIN_INFORMATIVE = 4


def _rel_level(a: float | None, b: float | None, bands: tuple[float, ...]) -> int:
    if not a or not b:
        return MISSING
    d = abs(a - b) / max(a, b)
    for i, edge in enumerate(bands):
        if d <= edge:
            return len(bands) - i
    return 0


def distance_m(la1: float, ln1: float, la2: float, ln2: float) -> float:
    """Equirectangular distance in metres; exact enough below a few kilometres."""
    k = 111_320.0
    dx = (ln2 - ln1) * k * math.cos(math.radians((la1 + la2) / 2))
    dy = (la2 - la1) * k
    return math.hypot(dx, dy)


def _geo_level(a: Ad, b: Ad) -> int:
    if a.lat is None or a.lng is None or b.lat is None or b.lng is None:
        return MISSING
    d = distance_m(a.lat, a.lng, b.lat, b.lng)
    for i, edge in enumerate(_GEO_BANDS_M):
        if d <= edge:
            return 3 - i
    return 0


def _same(a, b) -> int:
    return MISSING if a is None or b is None else int(a == b)


class TfIdf:
    """Cosine similarity of ad texts. IDF is learned from every ad, so words that appear in
    most ads ("house", "marla", the area name) count for little and rare ones (a street
    number, a block name) count for a lot."""

    def __init__(self, ads: list[Ad]):
        docs = [Counter(tokens(a.text)) for a in ads]
        df: Counter[str] = Counter()
        for d in docs:
            df.update(d.keys())
        n = max(len(ads), 1)
        # Words used by more than 1.5% of all ads are template ("marla", "house", an area name,
        # "for sale in"): they appear in every ad of that kind, so they prove nothing. Drop them.
        self._idf = {t: math.log((1 + n) / (1 + c)) + 1 for t, c in df.items() if c <= max(5, 0.015 * n)}
        docs = [Counter({t: k for t, k in d.items() if t in self._idf}) for d in docs]
        self._vec: list[dict[str, float] | None] = [None] * len(ads)
        self._docs = docs

    def vec(self, i: int) -> dict[str, float]:
        v = self._vec[i]
        if v is None:
            w = {t: (1 + math.log(c)) * self._idf[t] for t, c in self._docs[i].items()}
            norm = math.sqrt(sum(x * x for x in w.values())) or 1.0
            v = self._vec[i] = {t: x / norm for t, x in w.items()}
        return v

    def cosine(self, i: int, j: int) -> float | None:
        a, b = self.vec(i), self.vec(j)
        if len(a) < MIN_INFORMATIVE or len(b) < MIN_INFORMATIVE:  # too little left to judge
            return None
        if not a or not b:
            return None
        if len(a) > len(b):
            a, b = b, a
        return sum(x * b.get(t, 0.0) for t, x in a.items())


def _text_level(sim: float | None) -> int:
    if sim is None:
        return MISSING
    for i, edge in enumerate(_TEXT_BANDS):
        if sim >= edge:
            return len(_TEXT_BANDS) - i
    return 0


def _ident_level(a: Ad, b: Ad) -> int:
    """1: they name a common plot/street/flat and contradict none; 0: they name different ones
    for the same kind (plot 49 vs plot 51); -1: nothing comparable."""
    ia, ib = a.idents or frozenset(), b.idents or frozenset()
    if not ia or not ib:
        return MISSING
    kinds_a = {x.split(" ", 1)[0]: x for x in ia}
    kinds_b = {x.split(" ", 1)[0]: x for x in ib}
    shared = kinds_a.keys() & kinds_b.keys()
    if not shared:
        return MISSING
    return 0 if any(kinds_a[k] != kinds_b[k] for k in shared) else 1


def compare(a: Ad, b: Ad, text_sim: float | None) -> tuple[int, ...]:
    la, lb = norm_text(a.locality), norm_text(b.locality)
    return (
        _same(a.phone_hash, b.phone_hash),
        _rel_level(a.price, b.price, _REL_BANDS["price"]),
        _rel_level(a.size_sqft, b.size_sqft, _REL_BANDS["size"]),
        _geo_level(a, b),
        _same(a.bedrooms, b.bedrooms),
        _same(a.bathrooms, b.bathrooms),
        MISSING if not la or not lb else int(la == lb),
        _ident_level(a, b),
        _text_level(text_sim),
    )
