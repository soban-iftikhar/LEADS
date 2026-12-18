"""Who to message about a property (DR-10, SPEC_00 3.8): mostly people selling a similar property nearby.

The buyer pool is intel.seller_contact_links joined to their portal ads. The database query narrows
it (city, property group, price band, not on the do-not-contact list); this module scores what is
left. Pure functions only, so the ranking is unit-tested.
"""

from dataclasses import asdict, dataclass
from datetime import datetime

from leads.geo.resolver import km

# A LEADS listing's form type -> the portal categories its likely buyers sell (leads_scraper/categories.py).
FORM_CATEGORIES: dict[str, tuple[str, ...]] = {
    "HOUSE": ("house", "portion", "farmhouse", "room"),
    "FLAT": ("flat", "penthouse"),
    "PLOT": ("residential_plot", "commercial_plot"),
    "COMMERCIAL": ("shop", "office", "warehouse", "factory", "building", "commercial_other", "commercial_plot"),
}
# The finer type picked in the listing form (src/lib/property-types.ts) -> its portal category.
SUBTYPE_CATEGORY: dict[str, str] = {
    "house": "house", "upper-portion": "portion", "lower-portion": "portion", "farm-house": "farmhouse",
    "room": "room", "flat": "flat", "penthouse": "penthouse", "residential-plot": "residential_plot",
    "commercial-plot": "commercial_plot", "shop": "shop", "office": "office", "warehouse": "warehouse",
    "factory": "factory", "building": "building", "plaza": "building",
}
FORM_DEFAULT = {"HOUSE": "house", "FLAT": "flat", "PLOT": "residential_plot", "COMMERCIAL": "commercial_other"}

WEIGHTS = {"place": 0.35, "price": 0.25, "type": 0.20, "propensity": 0.10, "fresh": 0.10}
SAME_CITY_PLACE = 0.35  # no coordinates and another area: only the city is known to match
SIMILAR_TYPE = 0.6  # same group (a portion for a house), not the exact type
UNKNOWN_PROPENSITY = 0.5
FRESH_DAYS, STALE_DAYS, STALE_SCORE = 30, 180, 0.3


@dataclass(frozen=True)
class MatchParams:
    """How wide a campaign looks. Stored in app.campaigns.match_params; an admin can set them on a manual campaign."""
    price_window_pct: int = 25
    radius_km: float = 5.0
    same_type: bool = False  # only the exact property type, not its whole group
    max_targets: int = 200  # most people waiting to be messaged at once
    targets_per_lead: int = 20  # people picked per lead still owed

    @classmethod
    def from_json(cls, raw: object) -> "MatchParams":
        d = raw if isinstance(raw, dict) else {}
        base = cls()

        def num(key: str, lo: float, hi: float, cast):
            v = d.get(key)
            ok = isinstance(v, int | float) and not isinstance(v, bool) and lo <= v <= hi
            return cast(v) if ok else getattr(base, key)

        return cls(
            price_window_pct=num("price_window_pct", 5, 100, int),
            radius_km=num("radius_km", 0.5, 50, float),
            same_type=d["same_type"] if isinstance(d.get("same_type"), bool) else base.same_type,
            max_targets=num("max_targets", 10, 2000, int),
            targets_per_lead=num("targets_per_lead", 1, 200, int),
        )

    def to_json(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class Subject:
    """The LEADS listing the campaign promotes."""
    category: str  # HOUSE | FLAT | PLOT | COMMERCIAL
    sub_type: str | None
    price_pkr: int
    lat: float | None = None
    lng: float | None = None

    @property
    def portal_category(self) -> str:
        if self.sub_type in SUBTYPE_CATEGORY and SUBTYPE_CATEGORY[self.sub_type] in FORM_CATEGORIES.get(self.category, ()):
            return SUBTYPE_CATEGORY[self.sub_type]
        return FORM_DEFAULT.get(self.category, "house")


@dataclass(frozen=True)
class Candidate:
    """One portal ad of a possible buyer (a contact may have several)."""
    contact_id: str
    master_listing_id: str
    category: str
    price_pkr: int
    same_locality: bool
    lat: float | None
    lng: float | None
    listed_at: datetime | None
    propensity: float | None


def categories_for(s: Subject, p: MatchParams) -> list[str]:
    return [s.portal_category] if p.same_type else list(FORM_CATEGORIES.get(s.category, (s.portal_category,)))


def price_band(price: int, pct: int) -> tuple[int, int]:
    return int(price * (100 - pct) / 100), int(price * (100 + pct) / 100)


def _place(s: Subject, c: Candidate, radius: float) -> float | None:
    if c.same_locality:
        return 1.0
    if None in (s.lat, s.lng, c.lat, c.lng):
        return SAME_CITY_PLACE
    d = km(s.lat, s.lng, c.lat, c.lng)
    return None if d > radius else 1.0 - 0.5 * d / radius


def _fresh(listed_at: datetime | None, now: datetime) -> float:
    if listed_at is None:
        return STALE_SCORE
    age = (now - listed_at).total_seconds() / 86400
    if age <= FRESH_DAYS:
        return 1.0
    if age >= STALE_DAYS:
        return STALE_SCORE
    return 1.0 - (1.0 - STALE_SCORE) * (age - FRESH_DAYS) / (STALE_DAYS - FRESH_DAYS)


def score(s: Subject, c: Candidate, p: MatchParams, now: datetime) -> float | None:
    """0..1, higher = more likely to want this property. None = too far away."""
    place = _place(s, c, p.radius_km)
    if place is None or s.price_pkr <= 0:
        return None
    window = s.price_pkr * p.price_window_pct / 100
    price = max(0.0, 1.0 - abs(c.price_pkr - s.price_pkr) / window) if window else 0.0
    kind = 1.0 if c.category == s.portal_category else SIMILAR_TYPE
    prop = UNKNOWN_PROPENSITY if c.propensity is None else max(0.0, min(1.0, c.propensity))
    total = (WEIGHTS["place"] * place + WEIGHTS["price"] * price + WEIGHTS["type"] * kind
             + WEIGHTS["propensity"] * prop + WEIGHTS["fresh"] * _fresh(c.listed_at, now))
    return round(total, 4)


def rank(s: Subject, candidates: list[Candidate], p: MatchParams, now: datetime, limit: int) -> list[tuple[str, str, float]]:
    """(contact_id, master_listing_id, score) for the best `limit` people, each once, by their best ad."""
    best: dict[str, tuple[str, str, float]] = {}
    for c in candidates:
        sc = score(s, c, p, now)
        if sc is not None and (c.contact_id not in best or sc > best[c.contact_id][2]):
            best[c.contact_id] = (c.contact_id, c.master_listing_id, sc)
    return sorted(best.values(), key=lambda t: (-t[2], t[0]))[:max(0, limit)]


def to_plan(lead_count: int, delivered: int, waiting: int, p: MatchParams) -> int:
    """How many more people to pick: enough for the leads still owed, never more than max_targets waiting."""
    owed = max(0, lead_count - delivered)
    return max(0, min(p.max_targets, owed * p.targets_per_lead) - waiting)
