"""Train, evaluate on a later period, and promote only models that pass their gates.

    python -m leads.ml.train                 # train both, write report, promote what passes
    python -m leads.ml.train --no-promote    # evaluate only (safe on production data)

The report (reports/ml-<time>.md and .json) answers: how far off are price predictions,
better than the area median or not, and do listings called "hot" really leave faster.
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

from leads.ml import dataset, features, models, registry

log = logging.getLogger(__name__)


def run(pool, model_dir: Path, *, promote: bool = True, report_dir: Path | None = None) -> dict:
    listings, prices, tracking_started = dataset.load(pool)
    data_end = features.observed_until(listings) if len(listings) else None

    price_df = features.price_frame(listings, prices) if len(listings) else pd.DataFrame()
    price_model, price_metrics = models.train_price(price_df) if len(price_df) else (None, {"rows": 0, "gate": {"passed": False, "reasons": ["no listings"]}})

    snaps = features.hot_frame(listings, prices, tracking_started, data_end) if data_end is not None else pd.DataFrame()
    hot_model, hot_metrics = models.train_hot(snaps)

    report = {"trained_at": datetime.now(UTC).isoformat(timespec="seconds"), "listings": len(listings),
              "exit_tracking_started": str(tracking_started) if tracking_started is not None else None,
              "data_end": str(data_end) if data_end is not None else None,
              "price": price_metrics, "hot": hot_metrics, "promoted": {}}
    if promote:
        if price_model is not None:
            report["promoted"]["price"] = registry.save(model_dir, "price", price_model, {"metrics": price_metrics})
        if hot_model is not None:
            report["promoted"]["hot"] = registry.save(model_dir, "hot", hot_model, {"metrics": hot_metrics})
    if report_dir is not None:
        report_dir.mkdir(parents=True, exist_ok=True)
        stem = report_dir / f"ml-{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}"
        stem.with_suffix(".json").write_text(json.dumps(report, indent=2, default=str))
        stem.with_suffix(".md").write_text(to_markdown(report))
    return report


def _pct(v) -> str:
    return "n/a" if v is None else f"{v:.1%}"


def to_markdown(r: dict) -> str:
    p, h = r["price"], r["hot"]
    lines = [f"# LEADS model report ({r['trained_at']})", "",
             f"Listings: {r['listings']}. Exit tracking since: {r['exit_tracking_started'] or 'not started'}. Data up to: {r['data_end']}.", "",
             "## Price model (fair asking price)", ""]
    if "model" in p:
        m, b = p["model"], p["baseline_area_median"]
        lines += [f"Method: {p['protocol']}. {p['weeks_of_history']} weeks of history; {p['test']} listings evaluated.", "",
                  "| | Median error | Mean error | Within 10% | Within 20% |", "|---|---|---|---|---|",
                  f"| Model | {_pct(m['mdape'])} | {_pct(m['mape'])} | {_pct(m['within_10pct'])} | {_pct(m['within_20pct'])} |",
                  f"| Area median (CMA) | {_pct(b['mdape'])} | {_pct(b['mape'])} | {_pct(b['within_10pct'])} | {_pct(b['within_20pct'])} |", "",
                  f"80% price range really contained the price {_pct(p['interval_80_coverage'])} of the time (target 80%).", ""]
        n = p.get("new_area_check")
        if n:
            lines += ["Hardest case, areas the model has never seen (whole areas held out; reported, not gated):",
                      f"median error {_pct(n['model']['mdape'])} for the model against {_pct(n['baseline_area_median']['mdape'])} for the region median.", ""]
    lines += [f"**Gate: {'PASSED' if p['gate']['passed'] else 'NOT PASSED'}** " + "; ".join(p["gate"]["reasons"]), "",
              "## Hot model (leaves the market within 30 days)", ""]
    if "auc" in h:
        lines += [f"Tested on {h['test']} listing-weeks from {h['test_from']}; {h['positives_test']} of them left within 30 days "
                  f"(base rate {_pct(h['base_exit_rate'])}).", "",
                  f"- AUC {h['auc']:.3f} (0.5 = coin toss). Calibration error {_pct(h['ece'])}. Brier {h['brier']:.4f} vs {h['brier_baseline']:.4f} for always guessing the base rate.",
                  f"- **Hot** (top 10%): {_pct(h['hot']['actual_exit_rate'])} really left, {h['hot']['lift']:.2f}x the average; "
                  f"they hold {_pct(h['hot']['share_of_all_exits_caught'])} of all exits.",
                  f"- **Cool** (bottom 70%): {_pct(h['cool']['actual_exit_rate'])} left.", "",
                  "| Decile | Listings | Predicted | Actually left |", "|---|---|---|---|"]
        lines += [f"| {d['decile']} | {d['n']} | {_pct(d['predicted'])} | {_pct(d['actual'])} |" for d in h["deciles"]]
        a = h["areas"]
        if "spearman" in a:
            lines += ["", f"Areas ({a['areas']}): rank correlation between predicted and real exit rate {a['spearman']:.2f}; "
                      f"top fifth of areas really had {_pct(a['top_fifth_actual'])} exits vs {_pct(a['bottom_fifth_actual'])} in the bottom fifth."]
    lines += ["", f"**Gate: {'PASSED' if h['gate']['passed'] else 'NOT PASSED'}** " + "; ".join(h["gate"]["reasons"]), "",
              f"Promoted: {r['promoted'] or 'nothing (previous models, if any, stay in use)'}"]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--no-promote", action="store_true")
    ap.add_argument("--report-dir", type=Path, default=Path("reports"))
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    from leads.db import close_pool, get_pool
    from leads.settings import get_settings
    try:
        r = run(get_pool(), get_settings().ml_model_dir, promote=not args.no_promote, report_dir=args.report_dir)
    finally:
        close_pool()
    print(to_markdown(r))


if __name__ == "__main__":
    main()
