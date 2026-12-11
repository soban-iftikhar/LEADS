"""Market refresh: load once, compute each day, write snapshots and today's signals.

CLI (local check against your own database, writes nothing with --dry-run):
    python -m leads.intel.service --dry-run
    python -m leads.intel.service --backfill-days 365     # history for the trend chart
"""

from __future__ import annotations

import argparse
import logging
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from leads.intel import engine, repository

log = logging.getLogger(__name__)


@dataclass
class RefreshResult:
    days: int = 0
    snapshots: int = 0
    signals: int = 0
    labels: dict[str, int] = field(default_factory=dict)
    opportunities: list[engine.PriceSignal] = field(default_factory=list)


def today_pk() -> date:
    return datetime.now(ZoneInfo(repository.TZ)).date()


def refresh(pool, *, last_day: date | None = None, backfill_days: int = 0, dry_run: bool = False) -> RefreshResult:
    last_day = last_day or today_pk()
    first_day = last_day - timedelta(days=backfill_days)
    rows = repository.load_rows(pool, first_day, last_day)
    log.info("market refresh: %d listings loaded for %s..%s", len(rows), first_day, last_day)

    result = RefreshResult()
    for day in repository.days(first_day, last_day):
        baselines = engine.compute_baselines(rows, day)
        snaps = engine.snapshots(baselines, day)
        result.days += 1
        result.snapshots += len(snaps)
        if not dry_run:
            repository.save_snapshots(pool, day, snaps)
        if day == last_day:  # signals and benchmarks describe the market now, not history
            signals = engine.price_signals(rows, day, baselines)
            result.signals = len(signals)
            result.labels = dict(Counter(s.label for s in signals))
            result.opportunities = sorted((s for s in signals if s.label == "below_market"),
                                          key=lambda s: (s.confidence != "high", s.deviation_pct))
            if not dry_run:
                repository.save_signals(pool, signals)
                repository.save_benchmarks(pool, baselines)
    return result


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--day", type=date.fromisoformat, help="last day to compute (default: today, Asia/Karachi)")
    ap.add_argument("--backfill-days", type=int, default=0)
    ap.add_argument("--dry-run", action="store_true", help="compute and report, write nothing")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    from leads.db import close_pool, get_pool
    try:
        r = refresh(get_pool(), last_day=args.day, backfill_days=args.backfill_days, dry_run=args.dry_run)
    finally:
        close_pool()
    print(f"days={r.days} snapshots={r.snapshots} signals={r.signals} labels={r.labels}"
          + (" (dry run, nothing written)" if args.dry_run else ""))
    for s in r.opportunities[:15]:
        print(f"  {s.deviation_pct:7.1f}%  {s.price_per_marla:>14,.0f} vs {s.baseline_per_marla:>14,.0f} /marla "
              f"{s.category:5} {s.size_band:>3}  n={s.sample_size:<3} {s.confidence:6} {s.listing_id}")


if __name__ == "__main__":
    main()
