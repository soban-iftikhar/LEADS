"""Market intelligence engine: rules, edge cases, and accuracy on a synthetic market."""

import statistics
from datetime import date, timedelta

import pytest

from leads.intel import engine as e
from tests.intel_sim import simulate

DAY = date(2026, 12, 6)


def row(i, ppm, marla=10, *, loc="L1", cat="house", start=None, end=None, active=True, cluster=None, seen=None):
    return e.ListingRow(f"id{i}", loc, cat, int(ppm * marla), marla * e.MARLA_SQFT,
                        start or DAY - timedelta(days=5), end, seen or DAY, active, cluster)


def test_size_bands_match_dashboard():
    assert [e.size_band(m) for m in (3.9, 4, 5, 6, 7, 10, 12, 20, 22, 30)] == \
        [None, "5", "5", "5", None, "10", "10", "20", "20", None]


def test_per_marla_rejects_impossible_values():
    assert e.per_marla(row(1, 3_000_000)) == pytest.approx(3_000_000)
    assert e.per_marla(row(2, 30)) is None            # crore/lac parse error
    assert e.per_marla(row(3, 3_000_000, marla=0.2)) is None
    assert e.per_marla(e.ListingRow("x", "L", "house", 0, 2250, DAY, None, DAY, True)) is None


def test_rolling_window_bounds():
    assert e.on_market(row(1, 1, start=DAY - timedelta(days=100)), DAY)                       # still active
    assert e.on_market(row(2, 1, start=DAY - timedelta(days=60), end=DAY - timedelta(days=29)), DAY)
    assert not e.on_market(row(3, 1, start=DAY - timedelta(days=60), end=DAY - timedelta(days=30)), DAY)
    assert not e.on_market(row(4, 1, start=DAY + timedelta(days=1)), DAY)                     # future


def test_dedupe_keeps_latest_copy_per_cluster():
    a = row(1, 100, cluster="c", seen=DAY - timedelta(days=2))
    b = row(2, 90, cluster="c", seen=DAY)
    c = row(3, 80)
    assert {r.id for r in e.dedupe([a, b, c])} == {"id2", "id3"}


def test_outliers_cannot_move_the_median():
    values = [3_000_000 + i * 20_000 for i in range(10)] + [30_000_000, 40]
    kept, removed = e.split_outliers(values)
    assert sorted(removed) == [40, 30_000_000]
    assert statistics.median(kept) == pytest.approx(3_090_000)


def test_identical_prices_do_not_drop_everything():
    kept, removed = e.split_outliers([2e6] * 6 + [2.2e6, 9e6])
    assert removed == [9e6] and len(kept) == 7


def test_min_sample_required():
    rows = [row(i, 3_000_000) for i in range(4)]
    assert e.compute_baselines(rows, DAY) == {}
    assert ("L1", "HOUSE", "10") in e.compute_baselines(rows + [row(9, 3_000_000)], DAY)


def test_labels_and_thresholds():
    base = [row(i, 3_000_000 + i * 10_000) for i in range(10)]  # median 3.045M
    rows = base + [row(20, 2_580_000), row(21, 2_600_000), row(22, 3_600_000), row(23, 400_000)]
    snaps, sig = e.run_day(rows, DAY)
    by_id = {s.listing_id: s for s in sig}
    assert by_id["id20"].label == "below_market"     # 15.3% under
    assert by_id["id21"].label == "fair"             # 14.6% under: not enough
    assert by_id["id22"].label == "above_market"
    assert by_id["id23"].label == "suspect"          # absurdly cheap = bad data, not a deal
    assert snaps[0].size_band == "10" and snaps[0].listings == 10  # 3 far-off prices kept out of the median


def test_thin_band_falls_back_to_locality():
    rows = [row(i, 3_000_000, marla=7) for i in range(6)] + [row(9, 2_000_000, marla=10)]
    sig = {s.listing_id: s for s in e.run_day(rows, DAY)[1]}
    assert sig["id9"].size_band == "all" and sig["id9"].label == "below_market"
    assert sig["id9"].confidence in ("low", "medium")


def test_exited_listings_count_in_baseline_but_get_no_signal():
    rows = [row(i, 3_000_000, active=False, end=DAY - timedelta(days=3)) for i in range(5)] + [row(9, 3_000_000)]
    snaps, sig = e.run_day(rows, DAY)
    assert snaps[0].listings == 6 and [s.listing_id for s in sig] == ["id9"]


def test_other_categories_ignored():
    rows = [row(i, 3_000_000, cat="flat") for i in range(10)]
    assert e.run_day(rows, DAY) == ([], [])


def test_accuracy_on_synthetic_market():
    sim = simulate(DAY)
    baselines = e.compute_baselines(sim.rows, DAY)
    errs = [abs(b.median / sim.true_median[k] - 1) for k, b in baselines.items() if k[2] != e.ALL_SIZES and b.sample_size >= 10]
    assert len(errs) > 20
    assert statistics.median(errs) < 0.05      # typical area median within 5% of truth
    assert max(errs) < 0.15

    sig = e.price_signals(sim.rows, DAY, baselines)
    flagged = {s.listing_id for s in sig if s.label == "below_market"}
    scored = {s.listing_id for s in sig}
    planted = sim.bargains & scored
    assert len(flagged & planted) / len(planted) >= 0.95   # planted bargains found
    assert not (flagged & sim.errors)                      # a parse error is never sold as a bargain
    # Every flag must truly be >= ~15% under its area's TRUE price (2 pts slack for median error).
    # Many are ordinary listings: at 12% spread ~9% of any market sits that low by chance.
    truth = {r.id: r.price_pkr / e.marla(r) / sim.true_median[(r.locality_id, e.CATEGORIES[r.category],
             e.size_band(e.marla(r)) or "10")] for r in sim.rows if e.size_band(e.marla(r))}
    checked = [truth[i] for i in flagged if i in truth]
    assert sum(t <= 0.87 for t in checked) / len(checked) >= 0.9
