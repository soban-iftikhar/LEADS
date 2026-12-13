"""Exit tracker by hand.

    python -m leads.lifecycle --sample 10   # check 10 stale listings per portal, print verdicts, write nothing
    python -m leads.lifecycle --run         # the real thing (what the daily task does)

Run --sample first on real portals: it shows whether removed ads are recognised before
anything is marked exited.
"""

import argparse
import logging

from leads.db import close_pool, get_pool
from leads.lifecycle import exit_check
from leads.lifecycle.tasks import PLATFORMS
from leads.settings import get_settings


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--sample", type=int, metavar="N")
    g.add_argument("--run", action="store_true")
    ap.add_argument("--platform", choices=PLATFORMS)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    s = get_settings()
    fetch = exit_check.default_fetcher(s.scraper_impersonate, s.scraper_proxy_pool)
    platforms = [args.platform] if args.platform else list(PLATFORMS)
    pool = get_pool()
    try:
        if args.run:
            from leads_scraper.regions import requests_per_minute
            print(exit_check.run(pool, platforms, per_platform=s.exit_check_per_platform, fetch=fetch,
                                 pace=lambda p: 60.0 / max(1, requests_per_minute(p))))
            return
        for p in platforms:
            with pool.connection() as conn:
                rows = conn.execute(exit_check._TARGETS_SQL, {"platform": p, "recheck": exit_check.RECHECK_AFTER,
                                                              "limit": args.sample}).fetchall()
            for r in rows:
                t = exit_check.Target(*r)
                page = fetch(t.url)
                status = page.status if page else "error"
                print(f"{p:7} {exit_check.classify(t, page):8} {status}  {t.url}" + (f"  -> {page.url}" if page and page.url != t.url else ""))
    finally:
        close_pool()


if __name__ == "__main__":
    main()
