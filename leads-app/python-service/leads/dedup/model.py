"""The record the matcher works on, and the text clean-up it needs."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

# Words that every ad contains; they say nothing about which property it is.
STOPWORDS = frozenset(
    "a an and are at available best by for from has have in is it its of on or sale rent the to "
    "with this that very new near beautiful prime location demand hot deal urgent call now "
    "contact please".split()
)
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def norm_text(s: str | None) -> str:
    return _NON_ALNUM.sub(" ", (s or "").lower()).strip()


def tokens(s: str | None) -> list[str]:
    return [t for t in norm_text(s).split() if t not in STOPWORDS and len(t) > 1]


_IDENT = re.compile(
    r"\b(plot|house|shop|showroom|street|st|block|unit|flat|apartment|apt|floor|sector|phase|lane|no)\.?\s*(?:no\.?|#|number)?\s*"
    r"([a-z]?-?\d{1,4}[a-z]?|[a-z])\b")
_SECTOR = re.compile(r"\b([b-i])\s?-?\s?(\d{1,2})(?:\s?/\s?(\d))?\b")  # Islamabad sectors: G-13, g13, E 7, F-10/3


_FLOORS = {"ground": 0, "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7,
           "eighth": 8, "ninth": 9, "tenth": 10}
_FLOOR = re.compile(r"\b(ground|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,2}(?:st|nd|rd|th)?)\s+floor\b")
_FLOOR_NO = re.compile(r"\bfloor\s*(?:no\.?|number|#)?\s*(\d{1,2})\b")


def identifiers(text: str | None) -> frozenset[str]:
    """Door-level identifiers an ad states about itself: "plot 49", "street 128", "flat 12", "shop 14", "g-13/4".
    Two ads of the same property name the same plot; two units of one building usually name
    different ones, which is the strongest sign they are NOT duplicates."""
    t = (text or "").lower()
    out = {f"{'street' if k == 'st' else 'flat' if k == 'apt' or k == 'apartment' else k} {v}"
           for k, v in _IDENT.findall(t)}
    out |= {f"sector {letter}-{n}" + (f"/{sub}" if sub else "") for letter, n, sub in _SECTOR.findall(t)}
    floors = {str(_FLOORS.get(w, re.sub(r"\D", "", w))) for w in _FLOOR.findall(t)} | set(_FLOOR_NO.findall(t))
    if len(floors) == 1:  # "ground floor, first floor and basement" names several: not an identifier
        out.add(f"floor {floors.pop()}")
    return frozenset(out)


@dataclass(slots=True)
class Ad:
    id: str
    platform: str
    purpose: str
    category: str
    price: float | None = None
    size_sqft: float | None = None
    bedrooms: int | None = None
    bathrooms: int | None = None
    lat: float | None = None
    lng: float | None = None
    phone_hash: str | None = None
    city: str | None = None
    locality: str | None = None
    text: str = ""                    # title + description
    seen_at: datetime | None = None
    n_images: int = 0
    truth: str | None = None          # real-property id; only set on synthetic data
    idents: frozenset[str] | None = None  # filled by match.score from the text

    @property
    def completeness(self) -> int:
        """How much we know about the ad; the most complete copy becomes the canonical one."""
        have = sum(v is not None for v in (self.price, self.size_sqft, self.bedrooms, self.bathrooms,
                                           self.lat, self.phone_hash, self.locality))
        return have * 10 + min(self.n_images, 10) + min(len(self.text) // 100, 10)
