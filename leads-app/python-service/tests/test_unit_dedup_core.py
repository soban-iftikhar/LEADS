"""Unit tests: duplicate detection building blocks (model, compare, blocking, fs, cluster, match)."""

from datetime import UTC, datetime

import numpy as np
import pytest

from leads.dedup import blocking, cluster, compare, fs, match
from leads.dedup.model import Ad, identifiers, norm_text, tokens

pytestmark = pytest.mark.unit


def ad(i="a", **kw):
    base = dict(id=i, platform="zameen", purpose="sale", category="house")
    base.update(kw)
    return Ad(**base)


# --- text helpers --------------------------------------------------------------------

NORM_TEXT_CASES = [
    ("G-13/4, Islamabad!", "g 13 4 islamabad"),
    ("  DHA   Phase 2 ", "dha phase 2"),
    (None, ""),
    ("", ""),
]


def test_norm_text():
    for s, out in NORM_TEXT_CASES:
        assert norm_text(s) == out


def test_tokens_drop_stopwords_and_single_letters():
    assert tokens("A beautiful house for sale in G 13 near park") == ["house", "13", "park"]


def test_tokens_empty():
    assert tokens(None) == []


@pytest.mark.parametrize("text, expected", [
    ("Plot 49 for sale", {"plot 49"}),
    ("House No. 12 street 5", {"house 12", "street 5"}),
    ("st 128 corner", {"street 128"}),
    ("Apartment 7B in tower", {"flat 7b"}),
    ("located in G-13/4", {"sector g-13/4"}),
    ("F 10 markaz", {"sector f-10"}),
    ("second floor flat", {"floor 2"}),
    ("floor no 3", {"floor 3"}),
])
def test_identifiers_found(text, expected):
    assert expected <= identifiers(text)


def test_identifiers_several_floors_are_not_an_identifier():
    assert not any(x.startswith("floor") for x in identifiers("ground floor and first floor with basement"))


def test_identifiers_empty_text():
    assert identifiers(None) == frozenset()


def test_completeness_rewards_known_fields():
    sparse = ad()
    full = ad(price=1, size_sqft=1, bedrooms=1, bathrooms=1, lat=1, phone_hash="h", locality="x", n_images=5,
              text="x" * 300)
    assert full.completeness == 7 * 10 + 5 + 3 and sparse.completeness == 0


def test_completeness_caps_images_and_text():
    assert ad(n_images=50, text="x" * 5000).completeness == 20


# --- compare --------------------------------------------------------------------------

PRICE_LEVELS_CASES = [
    (100.0, 100.0, 4),
    (100.0, 99.5, 3),
    (100.0, 96.0, 2),
    (100.0, 88.0, 1),
    (100.0, 50.0, 0),
    (None, 100.0, compare.MISSING),
    (0.0, 100.0, compare.MISSING),
]


def test_price_levels():
    for a, b, level in PRICE_LEVELS_CASES:
        assert compare._rel_level(a, b, compare._REL_BANDS["price"]) == level


def test_distance_zero_and_known():
    assert compare.distance_m(33.6, 73.0, 33.6, 73.0) == 0
    assert compare.distance_m(33.6, 73.0, 33.601, 73.0) == pytest.approx(111.3, rel=0.01)


GEO_LEVELS_CASES = [(0.0, 3), (0.001, 2), (0.004, 1), (0.02, 0)]


def test_geo_levels():
    for dlat, level in GEO_LEVELS_CASES:
        assert compare._geo_level(ad(lat=33.6, lng=73.0), ad(lat=33.6 + dlat, lng=73.0)) == level


def test_geo_missing_when_one_has_no_pin():
    assert compare._geo_level(ad(lat=33.6, lng=73.0), ad()) == compare.MISSING


SAME_CASES = [(1, 1, 1), (1, 2, 0), (None, 1, -1), (None, None, -1)]


def test_same():
    for a, b, out in SAME_CASES:
        assert compare._same(a, b) == out


TEXT_LEVELS_CASES = [(0.95, 4), (0.75, 3), (0.55, 2), (0.35, 1), (0.1, 0), (None, -1)]


def test_text_levels():
    for sim, level in TEXT_LEVELS_CASES:
        assert compare._text_level(sim) == level


IDENT_LEVELS_CASES = [
    ({"plot 49"}, {"plot 49"}, 1),
    ({"plot 49"}, {"plot 51"}, 0),
    ({"plot 49", "street 3"}, {"plot 49", "street 4"}, 0),
    ({"plot 49"}, {"street 3"}, -1),
    (set(), {"plot 49"}, -1),
]


def test_ident_levels():
    for ia, ib, level in IDENT_LEVELS_CASES:
        assert compare._ident_level(ad(idents=frozenset(ia)), ad(idents=frozenset(ib))) == level


def test_compare_returns_one_level_per_field():
    a = ad(price=1e7, size_sqft=1125, phone_hash="h", bedrooms=3, locality="G-13")
    b = ad("b", price=1e7, size_sqft=1125, phone_hash="h", bedrooms=4, locality="g 13")
    out = compare.compare(a, b, None)
    assert len(out) == len(compare.FIELDS)
    assert dict(zip(compare.FIELDS, out, strict=True)) == {
        "phone": 1, "price": 4, "size": 4, "geo": -1, "beds": 0, "baths": -1, "locality": 1, "ident": -1, "text": -1}


def test_tfidf_identical_texts_have_cosine_one():
    corpus = [ad(str(i), text=f"filler{i} words{i} more{i} other{i}") for i in range(30)]
    corpus += [ad("x", text="orchid street corner lawn marble basement"), ad("y", text="orchid street corner lawn marble basement")]
    t = compare.TfIdf(corpus)
    assert t.cosine(30, 31) == pytest.approx(1.0)


def test_tfidf_too_short_text_cannot_be_judged():
    t = compare.TfIdf([ad("a", text="orchid lawn"), ad("b", text="orchid lawn")])
    assert t.cosine(0, 1) is None


# --- blocking ---------------------------------------------------------------------------

def test_phone_block_pairs_same_seller():
    ads = [ad("a", phone_hash="h", size_sqft=1000), ad("b", phone_hash="h", size_sqft=1100), ad("c", phone_hash="z")]
    pairs, found = blocking.candidate_pairs(ads)
    assert (0, 1) in pairs and found["phone"] >= 1 and not any(2 in p for p in pairs)


def test_blocks_respect_purpose_and_category():
    ads = [ad("a", phone_hash="h"), ad("b", phone_hash="h", purpose="rent"), ad("c", phone_hash="h", category="flat")]
    assert blocking.candidate_pairs(ads)[0] == set()


def test_map_cell_block():
    ads = [ad("a", lat=33.6, lng=73.0), ad("b", lat=33.6001, lng=73.0001)]
    assert blocking.candidate_pairs(ads)[0] == {(0, 1)}


def test_locality_block_uses_normalised_name_and_city():
    ads = [ad("a", city="Islamabad", locality="G-13"), ad("b", city="islamabad", locality="g 13"),
           ad("c", city="Rawalpindi", locality="G-13")]
    assert blocking.candidate_pairs(ads)[0] == {(0, 1)}


def test_window_pairs_small_block_all_against_all():
    ads = [ad(str(i)) for i in range(4)]
    assert len(blocking._window_pairs([0, 1, 2, 3], ads, 0.1)) == 6


def test_window_pairs_large_block_limits_by_size():
    ads = [ad(str(i), size_sqft=1000 * 1.5 ** i) for i in range(30)]  # every size >10% from the next
    assert blocking._window_pairs(list(range(30)), ads, 0.1) == set()


def test_window_pairs_singleton():
    assert blocking._window_pairs([0], [ad()], 0.1) == set()


# --- FS model ----------------------------------------------------------------------------

def test_fs_default_weights_shapes():
    m = fs.FSModel()
    for f in compare.FIELDS:
        assert len(m.weights(f)) == compare.N_LEVELS[f]


def test_fs_ordinal_weights_never_decrease():
    m = fs.FSModel()
    for f in fs.ORDINAL:
        w = m.weights(f)
        assert all(w[i] <= w[i + 1] for i in range(len(w) - 1))


def test_fs_constraints_applied():
    m = fs.FSModel()
    assert m.weights("ident")[0] <= fs.CONTRADICTION_BITS
    assert m.weights("phone")[1] <= fs.SAME_PHONE_MAX_BITS
    assert m.weights("size")[0] <= fs.FAR_SIZE_BITS


def test_fs_missing_fields_add_nothing():
    m = fs.FSModel()
    levels = np.full((1, len(compare.FIELDS)), -1)
    assert m.llr(levels)[0] == 0.0


def test_fs_logodds_includes_prior():
    m = fs.FSModel(prior=0.5)
    assert m.logodds(np.full((1, len(compare.FIELDS)), -1))[0] == 0.0


def test_fs_prob_in_unit_interval():
    m = fs.FSModel()
    levels = np.array([[1, 4, 4, 3, 1, 1, 1, 1, 4], [0, 0, 0, 0, 0, 0, 0, 0, 0]])
    p = m.prob(levels)
    assert ((p >= 0) & (p <= 1)).all() and p[0] > p[1]


def test_fs_skip_removes_field():
    m = fs.FSModel()
    levels = np.array([[1, -1, -1, -1, -1, -1, -1, -1, -1]])
    assert m.llr(levels, frozenset({"phone"}))[0] == 0.0


def test_fs_json_round_trip():
    m = fs.FSModel(prior=0.1)
    back = fs.FSModel.from_json(m.to_json())
    assert back.prior == 0.1 and all(np.allclose(back.m[f], m.m[f]) for f in compare.FIELDS)


def test_fs_explain_lists_only_present_fields():
    out = fs.FSModel().explain(np.array([1, 4, -1, -1, -1, -1, -1, -1, -1]))
    assert set(out) == {"phone", "price"}


def test_fs_fit_empty_is_noop():
    m = fs.FSModel()
    assert m.fit(np.empty((0, len(compare.FIELDS)), dtype=int)) is m and m.iterations == 0


def test_fs_supervised_fit_learns_direction():
    dup = [1, 4, 4, 3, 1, 1, 1, 1, 4]
    diff = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    levels = np.array([dup] * 20 + [diff] * 80)
    labels = np.array([1] * 20 + [0] * 80)
    m = fs.FSModel().fit(levels, labels)
    assert m.weights("price")[4] > 0 > m.weights("price")[0] and m.prior == pytest.approx(0.2)


def test_fs_prior_is_capped():
    levels = np.array([[1, 4, 4, 3, 1, 1, 1, 1, 4]] * 10)
    m = fs.FSModel().fit(levels, np.ones(10))
    assert m.prior == fs.MAX_PRIOR


# --- cluster ---------------------------------------------------------------------------------

def test_cluster_merges_strong_pairs():
    groups = cluster.cluster(3, {(0, 1): 10.0, (1, 2): 9.0}, hi=4, lo=0)
    assert sorted(map(sorted, groups)) == [[0, 1, 2]]


def test_cluster_ignores_weak_pairs():
    assert sorted(map(sorted, cluster.cluster(2, {(0, 1): 1.0}, hi=4, lo=0))) == [[0], [1]]


def test_cluster_refuses_merge_with_contrary_evidence():
    groups = cluster.cluster(3, {(0, 1): 10.0, (1, 2): 9.0, (0, 2): -5.0}, hi=4, lo=0)
    assert sorted(map(sorted, groups)) == [[0, 1], [2]]


def test_cluster_respects_max_size():
    scored = {(i, i + 1): 10.0 for i in range(5)}
    groups = cluster.cluster(6, scored, hi=4, lo=0, max_size=3)
    assert max(len(g) for g in groups) <= 3


def test_cluster_singletons_included():
    assert len(cluster.cluster(4, {}, hi=4, lo=0)) == 4


def test_canonical_prefers_complete_then_recent():
    ads = [ad("a", price=1, seen_at=datetime(2026, 1, 1, tzinfo=UTC)),
           ad("b", price=1, size_sqft=1, seen_at=datetime(2025, 1, 1, tzinfo=UTC)),
           ad("c", price=1, size_sqft=1, seen_at=datetime(2026, 1, 1, tzinfo=UTC))]
    assert cluster.canonical([0, 1, 2], ads) == 2


# --- match ---------------------------------------------------------------------------------

def test_default_model_ships_and_loads():
    m = match.default_model()
    assert m is not None and 0 < m.prior < 1


def test_score_empty_input():
    sc = match.score([])
    assert sc.pairs == [] and match.group_all(sc) == []


def test_score_finds_obvious_cross_portal_duplicate():
    text = "5 marla house orchid street 12 corner lawn marble basement servant quarter"
    a = ad("a", platform="zameen", price=1.85e7, size_sqft=1125, bedrooms=4, bathrooms=5, phone_hash="h1",
           city="Islamabad", locality="G-13", lat=33.65, lng=72.969, text=text)
    b = ad("b", platform="olx", price=1.85e7, size_sqft=1125, bedrooms=4, bathrooms=5, phone_hash="h1",
           city="Islamabad", locality="G 13", lat=33.6501, lng=72.9691, text=text)
    sc = match.score([a, b], model=match.default_model())
    assert sc.pairs == [(0, 1)] and sc.odds[0] >= match.HI
    assert match.group_all(sc) == [(cluster.canonical([0, 1], [a, b]), [0, 1])]


def test_score_keeps_different_plots_apart():
    a = ad("a", price=1e7, size_sqft=1125, phone_hash="h", locality="G-13", text="plot 49 corner")
    b = ad("b", price=1e7, size_sqft=1125, phone_hash="h", locality="G-13", text="plot 51 corner")
    sc = match.score([a, b], model=match.default_model())
    assert sc.odds[0] < match.HI and match.group_all(sc) == []


def test_scored_prob_and_review_pairs():
    a = ad("a", price=1e7, size_sqft=1125, phone_hash="h")
    b = ad("b", price=1e7, size_sqft=1125, phone_hash="h")
    sc = match.score([a, b], model=match.default_model())
    assert 0 <= sc.prob[0] <= 1 and sc.row == {(0, 1): 0}
    sc.odds[0] = 2.0
    assert sc.review_pairs() == [0]


def test_cluster_ignores_order_of_input_pairs():
    scored = {(1, 2): 9.0, (0, 1): 10.0, (2, 3): 1.0}
    groups = cluster.cluster(4, dict(reversed(list(scored.items()))), hi=4, lo=0)
    assert sorted(map(sorted, groups)) == [[0, 1, 2], [3]]
