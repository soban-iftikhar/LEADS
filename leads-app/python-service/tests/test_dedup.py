import numpy as np

from leads.dedup.cluster import canonical, cluster
from leads.dedup.compare import FIELDS, MISSING, compare, distance_m
from leads.dedup.evaluate import group_pairs, prf, true_pairs
from leads.dedup.fs import FSModel
from leads.dedup.match import score
from leads.dedup.model import Ad, identifiers
from leads.dedup.synth import generate


def ad(i, **kw):
    base = dict(id=str(i), platform="olx", purpose="sale", category="house", price=1e7, size_sqft=1125.0,
                lat=33.6, lng=73.0, locality="G-13", city="Islamabad", text="5 marla house g-13")
    return Ad(**{**base, **kw})


def test_identifiers_read_door_level_numbers():
    assert {"plot 49", "street 128"} <= identifiers("G-13/4 Street 128 Plot No. 49 for sale")
    # one owner's two shops in one market: same price, size, pin and phone, told apart only by the shop number
    assert "shop 12" in identifiers("Shop No. 12 for sale G-10 Markaz") and "shop 14" in identifiers("Shop # 14, G-10 Markaz")
    assert "no 7" in identifiers("No. 7, Lane 3")
    assert identifiers("nice house") == frozenset()


def test_sectors_are_read_in_every_spelling():
    assert {"sector e-7"} == identifiers("E7 Best Rental Value Plaza") and {"sector f-10/3"} == identifiers("house in F-10/3")
    assert identifiers("G 13 street") >= {"sector g-13"} and identifiers("E7 plaza") != identifiers("F7 plaza")


def test_floors_tell_apart_units_in_one_building():
    a, b = identifiers("1 Bed Apartment (Seventh Floor) in Summit One"), identifiers("1 Bed Apartment (Fourth Floor) in Summit One")
    assert "floor 7" in a and "floor 4" in b and identifiers("flat on 3rd floor") == {"floor 3"}
    assert not any(x.startswith("floor") for x in identifiers("ground floor, first floor and basement"))


def test_missing_fields_are_not_compared():
    lv = dict(zip(FIELDS, compare(ad(1, lat=None, lng=None, phone_hash=None), ad(2), None), strict=True))
    assert lv["geo"] == MISSING and lv["phone"] == MISSING and lv["text"] == MISSING


def test_distance_is_in_metres():
    assert 100 < distance_m(33.6, 73.0, 33.601, 73.0) < 120


def test_contradicting_plot_numbers_outweigh_everything_else():
    a, b = ad(1, idents=identifiers("plot 49")), ad(2, idents=identifiers("plot 51"))
    row = np.array([compare(a, b, 0.95)])
    same = np.array([compare(a, ad(3, idents=identifiers("plot 49")), 0.95)])
    m = FSModel()
    assert m.logodds(row)[0] < m.logodds(same)[0] - 20


def test_cluster_refuses_chains_and_contradictions():
    scored = {(0, 1): 20.0, (1, 2): 19.0, (0, 2): -10.0}  # A~B, B~C but A is NOT C
    groups = cluster(3, scored, hi=6, lo=0)
    assert sorted(map(len, groups)) == [1, 2]
    assert cluster(4, {(0, 1): 9, (2, 3): 9}, 6, 0, max_size=2) and len(cluster(9, {(i, i + 1): 9 for i in range(8)}, 6, 0, max_size=3)) >= 3


def test_canonical_is_the_most_complete_copy():
    a, b = ad(1, bedrooms=None), ad(2, bedrooms=3, bathrooms=2)
    assert canonical([0, 1], [a, b]) == 1


def test_pipeline_beats_chance_on_synthetic_data():
    ads = generate(400, seed=5)
    sc = score(ads)
    truth = true_pairs(ads)
    p, r, f1 = prf(group_pairs(sc.groups()), truth)
    assert p > 0.7 and r > 0.6
    assert len(sc.pairs) < len(ads) * (len(ads) - 1) / 2 * 0.1  # blocking skips >90% of pairs
