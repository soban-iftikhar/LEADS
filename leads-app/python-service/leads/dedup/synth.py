"""Synthetic ads with known ground truth, so duplicate detection can be measured.

No labelled duplicate pairs exist for real data, so we build a world where we know the answer:
real-looking properties are posted on one or more portals, and each re-post is perturbed the
way real portals differ. The perturbations are parameterised from what we observe in our own
scrape (how often each portal gives a map pin, a phone number, bedrooms) and from how the
same advertiser really re-posts (rounded or negotiated prices, rewritten text, a different
contact number). Hard negatives are included on purpose: sibling units in the same building,
with near-identical size, price and position, which are the cases that cause false merges.

Honest caveat: the noise model is ours, so scores here are an optimistic bound, not a
prediction. Real precision is only known after labelling real pairs (evaluate.py exports them).
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta

from leads.dedup.model import Ad

# share of ads that carry the field, per portal (measured on the scraped data)
PROFILE = {
    "zameen": dict(geo=0.02, phone=0.70, beds=0.85),
    "olx": dict(geo=1.00, phone=0.95, beds=0.60),
    "ilaan": dict(geo=0.85, phone=0.25, beds=0.70),
    "graana": dict(geo=1.00, phone=1.00, beds=0.90),
}
AREAS = [  # (name, city, lat, lng, PKR per sqft)
    ("DHA Phase 2", "Islamabad", 33.5410, 73.1450, 38000), ("Bahria Town Phase 4", "Rawalpindi", 33.5200, 73.1130, 21000),
    ("Bahria Town Phase 7", "Rawalpindi", 33.4950, 73.1000, 19500), ("G-13", "Islamabad", 33.6500, 72.9690, 24000),
    ("G-11", "Islamabad", 33.6690, 72.9990, 31000), ("F-10", "Islamabad", 33.6930, 73.0100, 52000),
    ("E-11", "Islamabad", 33.7050, 72.9750, 33000), ("I-8", "Islamabad", 33.6650, 73.0750, 36000),
    ("Gulberg Greens", "Islamabad", 33.6000, 73.1500, 22000), ("PWD Housing", "Islamabad", 33.5700, 73.1580, 20000),
    ("Satellite Town", "Rawalpindi", 33.6430, 73.0650, 26000), ("Chaklala Scheme 3", "Rawalpindi", 33.6100, 73.0900, 24000),
    ("Saddar", "Rawalpindi", 33.5950, 73.0480, 30000), ("Park Road", "Islamabad", 33.6800, 73.1200, 18000),
    ("Soan Garden", "Islamabad", 33.5600, 73.1900, 17000), ("B-17", "Islamabad", 33.7000, 72.8400, 14000),
    ("Top City", "Islamabad", 33.6300, 73.0200, 15500), ("Faisal Town", "Islamabad", 33.6350, 72.9600, 25000),
    ("Media Town", "Islamabad", 33.5500, 73.1800, 21500), ("Judicial Colony", "Rawalpindi", 33.5850, 73.0250, 20500),
]
ALIAS = {"DHA Phase 2": "DHA Defence", "Bahria Town Phase 4": "Bahria Town Rawalpindi",
         "Bahria Town Phase 7": "Bahria Town Rawalpindi", "Gulberg Greens": "Gulberg"}
FEATURES = ("corner double unit solid construction near park main road gated society possession ready "
            "tiled floors marble lounge servant quarter basement garage lawn terrace gas electricity water "
            "sui boring covered area prime wide street ideal investment rental income new renovated "
            "furnished modern kitchen cabinets wardrobes air conditioner security cctv masjid school market "
            "hospital underground wiring double glazed windows imported fittings sun facing extra land").split()
STREETS = "alpha bravo delta omega sigma zeta orchid jasmine lotus cedar maple pine oak elm aster".split()


def _title(rng: random.Random, area: str, cat: str, size_marla: float, beds: int | None, purpose="sale") -> str:
    unit = f"{size_marla:g} marla"
    tpl = rng.choice([
        f"{unit} {cat} for {purpose} in {area}", f"{area} {unit} {cat} available", f"{cat} {unit} {area} for {purpose}",
        f"Beautiful {unit} {cat} {area}",
    ])
    return tpl + (f" {beds} bed" if beds and rng.random() < 0.5 else "")


def _property(rng: random.Random, k: int) -> dict:
    name, city, lat, lng, ppsf = rng.choice(AREAS)
    cat = rng.choices(["house", "flat", "plot", "shop"], [45, 25, 20, 10])[0]
    marla = rng.choice([3, 5, 7, 10, 14, 20, 40]) if cat in ("house", "plot") else rng.choice([2, 3, 4, 6, 8])
    size = marla * 225.0
    street = rng.choice(STREETS)
    sig = [f"{street}{rng.randint(1, 99)}", f"block {rng.choice('abcdefgh')}", f"street {rng.randint(1, 60)}"]
    sig.append(f"plot {rng.randint(1, 400)}" if cat in ("house", "plot", "shop") else f"flat {rng.randint(1, 60)}")
    words = rng.sample(FEATURES, rng.randint(8, 22)) + sig
    price = round(size * ppsf * rng.lognormvariate(0, 0.18) / 50_000) * 50_000
    beds = None if cat == "plot" else max(1, round(size / 450)) + rng.choice([0, 0, 1])
    return dict(id=f"P{k}", area=name, city=city, lat=lat + rng.gauss(0, 0.006), lng=lng + rng.gauss(0, 0.006),
                cat=cat, marla=marla, size=size, price=price, beds=beds, baths=None if beds is None else max(1, beds - rng.choice([0, 1])),
                words=words, phone=f"ph{rng.getrandbits(48):x}", advertiser=rng.random())


def _post(rng: random.Random, p: dict, platform: str, k: int, *, repost: bool, t0: datetime) -> Ad:
    prof = PROFILE[platform]
    price, size, lat, lng, phone = p["price"], p["size"], p["lat"], p["lng"], p["phone"]
    area = p["area"] if rng.random() > 0.4 else ALIAS.get(p["area"], p["area"])
    if repost:
        r = rng.random()
        price = price if r < 0.45 else round(price * rng.uniform(0.94, 1.06) / 10_000) * 10_000
        if r > 0.95:
            price *= rng.uniform(0.85, 1.15)
        r = rng.random()
        size = size if r < 0.6 else size * rng.uniform(0.97, 1.03)
        if r > 0.97:
            size *= rng.choice([2.0, 0.5, 9.0])  # gross unit mistake
        lat, lng = lat + rng.gauss(0, 0.0004), lng + rng.gauss(0, 0.0004)
        if rng.random() < 0.10:
            lat, lng = lat + rng.gauss(0, 0.003), lng + rng.gauss(0, 0.003)
        if rng.random() > 0.65:
            phone = f"ph{rng.getrandbits(48):x}"  # an agent, not the owner
        words = [w for w in p["words"] if rng.random() < rng.uniform(0.6, 0.95)] + rng.sample(FEATURES, rng.randint(0, 5))
    else:
        words = list(p["words"])
    rng.shuffle(words)
    has = lambda key: rng.random() < prof[key]  # noqa: E731
    beds = p["beds"] if p["beds"] is not None and has("beds") else None
    return Ad(id=f"A{k}", platform=platform, purpose="sale", category=p["cat"],
              price=float(price), size_sqft=float(size), bedrooms=beds,
              bathrooms=p["baths"] if beds is not None and rng.random() < 0.8 else None,
              lat=lat if has("geo") else None, lng=lng if has("geo") else None,
              phone_hash=phone if has("phone") else None, city=p["city"], locality=area,
              text=_title(rng, area, p["cat"], p["marla"], beds) + " " + " ".join(words),
              seen_at=t0 - timedelta(days=rng.randint(0, 20)), n_images=rng.randint(0, 10), truth=p["id"])


def generate(n_properties: int, seed: int, dup_rate: float = 0.30, sibling_rate: float = 0.15) -> list[Ad]:
    rng = random.Random(seed)
    t0 = datetime(2026, 12, 1)
    ads: list[Ad] = []
    k = 0
    platforms = list(PROFILE)
    for n in range(n_properties):
        p = _property(rng, n)
        first = rng.choice(platforms)
        ads.append(_post(rng, p, first, k, repost=False, t0=t0)); k += 1  # noqa: E702
        if rng.random() < dup_rate:
            for _ in range(2 if rng.random() < 0.25 else 1):
                other = first if rng.random() < 0.2 else rng.choice([x for x in platforms if x != first])
                ads.append(_post(rng, p, other, k, repost=True, t0=t0)); k += 1  # noqa: E702
        if p["beds"] is not None or p["cat"] == "plot":
            if rng.random() < sibling_rate:  # another unit in the same building / lane: NOT a duplicate
                s = dict(p, id=f"S{n}", lat=p["lat"] + rng.gauss(0, 0.0002), lng=p["lng"] + rng.gauss(0, 0.0002),
                         price=p["price"] if rng.random() < 0.2 else round(p["price"] * rng.uniform(0.88, 1.12) / 50_000) * 50_000,
                         size=p["size"] * rng.choice([1, 1, 1.03, 0.96]),
                         phone=p["phone"] if rng.random() < 0.5 else f"ph{rng.getrandbits(48):x}",
                         words=[w for w in p["words"] if not w.startswith(("plot ", "flat ")) and rng.random() < 0.6]
                         + rng.sample(FEATURES, 6)
                         + ([f"{'plot' if p['cat'] != 'flat' else 'flat'} {rng.randint(1, 400)}"] if rng.random() < 0.7 else []))
                ads.append(_post(rng, s, first if rng.random() < 0.5 else rng.choice(platforms), k, repost=False, t0=t0)); k += 1  # noqa: E702
    rng.shuffle(ads)
    return ads
