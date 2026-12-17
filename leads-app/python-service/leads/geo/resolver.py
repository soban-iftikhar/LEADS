"""Locality resolver: fills region_id and locality_id on listings the portal did not match for us.

Zameen gives us its own area ids; OLX, iLaan and Graana give only free text ("Bahria Town
Rawalpindi", "G-13/4", "DHA"). Market prices are grouped by area, so without this step those
portals are invisible to the market engine and to duplicate detection.

Matching, from most to least certain (the first that fits wins, and the method is recorded):
  exact      the portal's area text equals an area name or alias in that city
  sector     "G-13/4" or "g 13 4": the sector pattern is read and matched at its own level,
             then the parent sector ("G-13") when only that is configured
  contained  the longest configured area name that appears as whole words in the area text,
             title or description ("1 kanal house in DHA Phase 2" -> DHA Phase 2)
  nearest    the closest area centre within MAX_KM, for ads with a map pin and no usable text
A longer, more specific name always beats a shorter one, so "Bahria Town Phase 7" wins over
"Bahria Town". Ads whose city has no configured region are left alone. Nothing is guessed
outside these rules, and unmatched ads stay NULL (they are counted, not forced into an area).
"""

from __future__ import annotations

import logging
import math
import re
from collections import Counter
from dataclasses import dataclass, field

log = logging.getLogger(__name__)

MAX_KM = 2.5
_SECTOR = re.compile(r"\b([a-z])\s?-?\s?(\d{1,2})(?:\s?[/-]\s?(\d))?\b")
_NOISE = re.compile(r"\b(islamabad|rawalpindi|pakistan|punjab|ict|housing|society|scheme|sector|town|city)\b")
# Words that decorate an area name without changing which area it is.
_ALIAS_STRIP = re.compile(r"\b(phase|block|extension|ext|sector)\b")


def norm(s: str | None) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9/]+", " ", (s or "").lower())).strip()


def sector_key(s: str | None) -> tuple[str, str | None] | None:
    """("g-13", "4") for "G-13/4"; ("g-13", None) for "g 13". None when there is no sector pattern."""
    m = _SECTOR.search(norm(s))
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2)}", m.group(3)


@dataclass(frozen=True, slots=True)
class Area:
    id: str
    region_id: str
    name: str
    aliases: tuple[str, ...] = ()
    lat: float | None = None
    lng: float | None = None

    @property
    def keys(self) -> set[str]:
        return {k for k in (norm(self.name), *(norm(a) for a in self.aliases)) if k}


def km(a_lat: float, a_lng: float, b_lat: float, b_lng: float) -> float:
    dx = (b_lng - a_lng) * 111.32 * math.cos(math.radians((a_lat + b_lat) / 2))
    return math.hypot(dx, (b_lat - a_lat) * 110.57)


class Resolver:
    def __init__(self, areas: list[Area], regions: dict[str, str]):
        """`regions`: normalised city name -> region_id."""
        self.regions = regions
        self.by_region: dict[str, list[Area]] = {}
        for a in areas:
            if "test area" in norm(a.name):
                continue  # never resolve real ads into leftover test areas
            self.by_region.setdefault(a.region_id, []).append(a)
        self.exact = {rid: {k: a for a in lst for k in a.keys} for rid, lst in self.by_region.items()}

    def region_of(self, city: str | None) -> str | None:
        return self.regions.get(norm(city))

    def resolve(self, city: str | None, locality: str | None, title: str | None = None,
                lat: float | None = None, lng: float | None = None) -> tuple[str, Area | None, str]:
        """(region_id or "", area or None, method). Method is "" when nothing matched."""
        rid = self.region_of(city)
        if rid is None:
            return "", None, ""
        exact, areas = self.exact.get(rid, {}), self.by_region.get(rid, [])
        text = norm(locality)
        hay = f" {norm(' '.join(filter(None, (locality, title))))} "
        # the most specific configured name that appears as whole words in the area text or title
        best: tuple[int, Area] | None = None
        for a in areas:
            for k in a.keys:
                if len(k) >= 4 and f" {k} " in hay and (best is None or len(k) > best[0]):
                    best = (len(k), a)

        def more_specific(found: Area, key: str) -> tuple[str, Area, str] | None:
            """The title may name a phase or block of the area the portal only gave broadly."""
            if best and len(best[0:1]) and best[1] is not found and any(k.startswith(key) and len(k) > len(key) for k in best[1].keys):
                return rid, best[1], "contained"
            return None

        if text in exact:
            hit = exact[text]
            return more_specific(hit, text) or (rid, hit, "exact")
        loose = lambda k: _ALIAS_STRIP.sub("", _NOISE.sub("", k)).strip()  # noqa: E731
        if loose(text):
            for k, a in exact.items():
                if loose(k) == loose(text):
                    return more_specific(a, k) or (rid, a, "exact")

        sec = sector_key(locality) or sector_key(title)
        if sec:
            base, sub = sec
            for cand in ((norm(f"{base}/{sub}"),) if sub else ()) + (norm(base),):
                if cand in exact:
                    return rid, exact[cand], "sector"

        if best:
            return rid, best[1], "contained"

        if lat is not None and lng is not None:
            near = [(km(lat, lng, a.lat, a.lng), a) for a in areas if a.lat is not None and a.lng is not None]
            if near:
                d, a = min(near, key=lambda t: t[0])
                if d <= MAX_KM:
                    return rid, a, "nearest"
        return rid, None, ""


@dataclass
class ResolveResult:
    seen: int = 0
    matched: int = 0
    region_only: int = 0
    unmatched: int = 0
    by_method: Counter = field(default_factory=Counter)
    unmatched_text: Counter = field(default_factory=Counter)


_AREAS = """SELECT l.id::text, l.region_id::text, l.name, COALESCE(l.aliases, '{}'), l.lat::float8, l.lng::float8
            FROM config.localities l WHERE l.active AND l.archived_at IS NULL"""
_REGIONS = "SELECT id::text, name FROM config.regions WHERE active"
_TODO = """SELECT id, city, locality, title, latitude::float8, longitude::float8
           FROM master.listings WHERE (locality_id IS NULL OR region_id IS NULL) AND archived_at IS NULL"""


def run(pool, *, dry_run: bool = False) -> ResolveResult:
    out = ResolveResult()
    with pool.connection() as conn, conn.cursor() as cur:
        cur.execute(_AREAS)
        areas = [Area(r[0], r[1], r[2], tuple(r[3]), r[4], r[5]) for r in cur.fetchall()]
        cur.execute(_REGIONS)
        regions = {norm(n): i for i, n in cur.fetchall()}
        res = Resolver(areas, regions)
        cur.execute(_TODO)
        todo = cur.fetchall()
        updates: list[tuple[str, str | None, object]] = []
        for lid, city, loc, title, lat, lng in todo:
            out.seen += 1
            rid, area, method = res.resolve(city, loc, title, lat, lng)
            if area:
                out.matched += 1
                out.by_method[method] += 1
                updates.append((rid, area.id, lid))
            elif rid:
                out.region_only += 1
                out.unmatched_text[(loc or "")[:40]] += 1
                updates.append((rid, None, lid))
            else:
                out.unmatched += 1
        if not dry_run and updates:
            cur.executemany("UPDATE master.listings SET region_id = %s::uuid, locality_id = COALESCE(%s::uuid, locality_id) WHERE id = %s", updates)
            conn.commit()
    log.info("locality resolver: %s", {"seen": out.seen, "matched": out.matched, "methods": dict(out.by_method)})
    return out


if __name__ == "__main__":
    import argparse

    from leads.db import get_pool

    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    r = run(get_pool(), dry_run=ap.parse_args().dry_run)
    print({"seen": r.seen, "matched": r.matched, "region_only": r.region_only, "no_region": r.unmatched, "methods": dict(r.by_method)})
    print("top unmatched area texts:", r.unmatched_text.most_common(12))
