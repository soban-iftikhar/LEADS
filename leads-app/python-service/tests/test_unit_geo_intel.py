"""Unit tests: locality resolver (leads.geo.resolver) and market engine (leads.intel.engine)."""

from datetime import date, timedelta

import pytest

from leads.geo import resolver as g
from leads.intel import engine as e

pytestmark = pytest.mark.unit

# --- resolver helpers ------------------------------------------------------------------


NORM_CASES = [
    ("G-13/4", "g 13/4"),
    ("  Bahria   Town, Phase 7 ", "bahria town phase 7"),
    (None, ""),
]


def test_norm():
    for s, out in NORM_CASES:
        assert g.norm(s) == out


SECTOR_KEY_CASES = [
    ("G-13/4", ("g-13", "4")),
    ("g 13 4", ("g-13", None)),
    ("G13", ("g-13", None)),
    ("F-10", ("f-10", None)),
    ("I-8/2 Islamabad", ("i-8", "2")),
    ("Bahria Town", None),
    (None, None),
]


def test_sector_key():
    for s, key in SECTOR_KEY_CASES:
        assert g.sector_key(s) == key


def test_km_zero_and_one_degree_latitude():
    assert g.km(33.6, 73.0, 33.6, 73.0) == 0
    assert g.km(33.0, 73.0, 34.0, 73.0) == pytest.approx(110.57)


def test_area_keys_include_aliases():
    a = g.Area("1", "r", "DHA Phase 2", ("DHA Defence", ""))
    assert a.keys == {"dha phase 2", "dha defence"}


# --- resolver ----------------------------------------------------------------------------

AREAS = [
    g.Area("bt", "rwp", "Bahria Town", lat=33.52, lng=73.11),
    g.Area("bt7", "rwp", "Bahria Town Phase 7", lat=33.495, lng=73.10),
    g.Area("g13", "isb", "G-13", lat=33.65, lng=72.969),
    g.Area("g134", "isb", "G-13/4"),
    g.Area("dha2", "isb", "DHA Phase 2", ("DHA Defence",)),
    g.Area("f10", "isb", "F-10", lat=33.693, lng=73.01),
    g.Area("junk", "isb", "Test Area 1"),
]
REGIONS = {"islamabad": "isb", "rawalpindi": "rwp"}


@pytest.fixture
def res():
    return g.Resolver(AREAS, REGIONS)


def test_unknown_city_left_alone(res):
    assert res.resolve("Lahore", "DHA") == ("", None, "")


def test_region_of_is_normalised(res):
    assert res.region_of(" ISLAMABAD ") == "isb"


def test_exact_match(res):
    rid, area, method = res.resolve("Islamabad", "G-13")
    assert (rid, area.id, method) == ("isb", "g13", "exact")


def test_exact_alias_match(res):
    assert res.resolve("Islamabad", "DHA Defence")[1].id == "dha2"


def test_loose_exact_drops_noise_words(res):
    assert res.resolve("Rawalpindi", "Bahria Town Rawalpindi")[1].id == "bt"


def test_title_names_more_specific_area(res):
    rid, area, method = res.resolve("Rawalpindi", "Bahria Town", title="10 marla house Bahria Town Phase 7")
    assert area.id == "bt7" and method == "contained"


def test_sector_sub_level(res):
    _, area, method = res.resolve("Islamabad", "g 13 / 4 street 5")
    assert area.id == "g134" and method == "sector"


def test_sector_falls_back_to_parent(res):
    _, area, method = res.resolve("Islamabad", "G-13/2")
    assert area.id == "g13" and method == "sector"


def test_contained_in_title(res):
    _, area, method = res.resolve("Islamabad", None, title="1 kanal house in DHA Phase 2 for sale")
    assert area.id == "dha2" and method == "contained"


def test_nearest_by_map_pin(res):
    _, area, method = res.resolve("Islamabad", "somewhere", lat=33.651, lng=72.97)
    assert area.id == "g13" and method == "nearest"


def test_too_far_pin_unmatched(res):
    assert res.resolve("Islamabad", "somewhere", lat=34.5, lng=72.0) == ("isb", None, "")


def test_test_areas_never_matched(res):
    assert res.resolve("Islamabad", "Test Area 1") == ("isb", None, "")


# --- engine helpers -------------------------------------------------------------------------

DAY = date(2026, 12, 1)


def row(i, price, marla=5.0, loc="L1", cat="house", active=True, frm=DAY - timedelta(days=5), to=None,
        seen=DAY, cluster=None):
    return e.ListingRow(str(i), loc, cat, price, marla * e.MARLA_SQFT, frm, to, seen, active, cluster)


SIZE_BAND_CASES = [(5, "5"), (4, "5"), (6, "5"), (10, "10"), (20, "20"), (7, None), (50, None)]


def test_size_band():
    for marlas, band in SIZE_BAND_CASES:
        assert e.size_band(marlas) == band


def test_marla_conversion():
    assert e.marla(row(1, 1, marla=10)) == 10


def test_per_marla_valid():
    assert e.per_marla(row(1, 10_000_000, marla=5)) == 2_000_000


PER_MARLA_REJECTS_IMPOSSIBLE_CASES = [(0, 5), (10_000_000, 0), (10_000_000, 0.5), (10_000_000, 500), (100, 5),
                                          (10**12, 1)]


def test_per_marla_rejects_impossible():
    for price, marla in PER_MARLA_REJECTS_IMPOSSIBLE_CASES:
        assert e.per_marla(row(1, price, marla=marla)) is None


ON_MARKET_CASES = [
    (DAY - timedelta(days=5), None, True),
    (DAY + timedelta(days=1), None, False),
    (DAY - timedelta(days=60), DAY - timedelta(days=29), True),
    (DAY - timedelta(days=60), DAY - timedelta(days=30), False),
    (DAY, DAY, True),
]


def test_on_market():
    for frm, to, on in ON_MARKET_CASES:
        assert e.on_market(row(1, 1, frm=frm, to=to), DAY) is on


def test_dedupe_keeps_latest_copy_per_cluster():
    a = row("a", 1, cluster="k", seen=DAY - timedelta(days=2))
    b = row("b", 2, cluster="k", seen=DAY)
    c = row("c", 3)
    assert sorted(r.id for r in e.dedupe([a, b, c])) == ["b", "c"]


def test_split_outliers_small_lists_untouched():
    assert e.split_outliers([1.0, 100.0]) == ([1.0, 100.0], [])


def test_split_outliers_removes_extreme():
    kept, removed = e.split_outliers([100.0, 101.0, 99.0, 102.0, 98.0, 10_000.0])
    assert removed == [10_000.0] and len(kept) == 5


def test_split_outliers_zero_mad_keeps_within_half():
    kept, removed = e.split_outliers([100.0, 100.0, 100.0, 140.0, 400.0])
    assert kept == [100.0, 100.0, 100.0, 140.0] and removed == [400.0]


def test_baseline_needs_min_sample():
    assert e.baseline_of([1.0, 2.0, 3.0, 4.0]) is None


def test_baseline_median_and_quartiles():
    b = e.baseline_of([10.0, 20.0, 30.0, 40.0, 50.0])
    assert (b.median, b.sample_size, b.p25, b.p75, b.outliers_removed) == (30.0, 5, 20.0, 40.0, 0)


def _market(prices, **kw):
    return [row(i, p, **kw) for i, p in enumerate(prices)]


def test_compute_baselines_band_and_all():
    rows = _market([10_000_000] * 6)
    keys = set(e.compute_baselines(rows, DAY))
    assert keys == {("L1", "HOUSE", "5"), ("L1", "HOUSE", "all")}


def test_compute_baselines_ignores_other_categories():
    assert e.compute_baselines(_market([10_000_000] * 6, cat="flat"), DAY) == {}


def test_snapshots_exclude_all_band():
    snaps = e.snapshots(e.compute_baselines(_market([10_000_000] * 6), DAY), DAY)
    assert [s.size_band for s in snaps] == ["5"] and snaps[0].median_per_marla == 2_000_000


@pytest.mark.parametrize("price, label", [
    (8_000_000, "below_market"),
    (10_000_000, "fair"),
    (12_000_000, "above_market"),
    (3_000_000, "suspect"),
    (30_000_000, "suspect"),
])
def test_price_signal_labels(price, label):
    rows = _market([10_000_000] * 10) + [row("t", price)]
    sig = {s.listing_id: s for s in e.price_signals(rows, DAY, e.compute_baselines(rows, DAY))}
    assert sig["t"].label == label


def test_price_signal_skips_inactive():
    rows = _market([10_000_000] * 6) + [row("t", 8_000_000, active=False)]
    assert "t" not in {s.listing_id for s in e.price_signals(rows, DAY, e.compute_baselines(rows, DAY))}


CONFIDENCE_LEVELS_CASES = [(5, "low"), (10, "medium"), (25, "high")]


def test_confidence_levels():
    for n, conf in CONFIDENCE_LEVELS_CASES:
        assert e._confidence(n) == conf


def test_locality_wide_baseline_caps_confidence():
    rows = [row(i, 10_000_000 * (m / 5), marla=m) for i, m in enumerate([7.0] * 30)]  # 7 marla: no band
    sig = e.price_signals(rows, DAY, e.compute_baselines(rows, DAY))
    assert sig and all(s.size_band == "all" and s.confidence == "medium" for s in sig)


def test_run_day_returns_snapshots_and_signals():
    snaps, sigs = e.run_day(_market([10_000_000] * 6), DAY)
    assert len(snaps) == 1 and len(sigs) == 6 and all(s.label == "fair" for s in sigs)


def test_per_marla_accepts_exact_bounds():
    low = e.PER_MARLA_BOUNDS[0] * 10  # 10 marla at the cheapest plausible rate
    assert e.per_marla(row(1, int(low), marla=10)) == e.PER_MARLA_BOUNDS[0]
