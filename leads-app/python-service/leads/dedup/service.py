"""dedup.run: find cross-portal duplicates among active ads and store the clusters.

    python -m leads.dedup.service --dry-run      # report only, write nothing
"""

from __future__ import annotations

import argparse
import logging
from collections import Counter

from leads.dedup import repository
from leads.dedup.match import group_all, score

log = logging.getLogger(__name__)


def run(pool, *, dry_run: bool = False) -> dict:
    ads = repository.load_ads(pool)
    sc = score(ads)
    groups = group_all(sc)
    cross = sum(1 for _, g in groups if len({ads[i].platform for i in g}) > 1)
    out = {"ads": len(ads), "candidate_pairs": len(sc.pairs), "clusters": len(groups), "cross_portal": cross,
           "ads_in_clusters": sum(len(g) for _, g in groups), "review_pairs": len(sc.review_pairs()),
           "sizes": dict(Counter(len(g) for _, g in groups)), "prior": round(sc.model.prior, 4), "used_default_model": sc.used_default}
    if not dry_run:
        repository.save_clusters(pool, [(ads[c].id, [ads[i].id for i in g]) for c, g in groups])
    log.info("dedup: %s", out)
    return out


if __name__ == "__main__":
    from leads.db import get_pool
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    logging.basicConfig(level=logging.INFO)
    print(run(get_pool(), dry_run=ap.parse_args().dry_run))
