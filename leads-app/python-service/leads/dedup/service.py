"""dedup.run: find cross-portal duplicates among active ads and store the clusters.

    python -m leads.dedup.service --dry-run      # report only, write nothing
"""

from __future__ import annotations

import argparse
import logging
from collections import Counter

from leads.dedup import repository
from leads.dedup.match import HI, group_all, score

MODEL_VERSION = "fs-em-v1"

log = logging.getLogger(__name__)


QUEUE_MAX = 400      # the review queue stays small enough for one person
QUEUE_MIN_BITS = 0.0  # below this a pair is simply "different"
DECIDED = 60.0       # a person's decision outweighs any evidence


def apply_decisions(sc, ads, decided: dict[tuple[str, str], str]) -> int:
    """A person said SAME or DIFFERENT: that pair is final, whatever the model thinks."""
    ix = {a.id: i for i, a in enumerate(ads)}
    n = 0
    for (a, b), verdict in decided.items():
        i, j = ix.get(a), ix.get(b)
        if i is None or j is None:
            continue
        r = sc.row.get((min(i, j), max(i, j)))
        if r is not None:
            sc.odds[r] = DECIDED if verdict == "SAME" else -DECIDED
            n += 1
    return n


def queue_rows(sc, ads, hi: float, decided: dict) -> list[tuple[str, str, float, dict]]:
    """Pairs a person should look at: plausible but not sure enough to merge. Cross-portal first, then by score."""
    rows = []
    for k in sc.review_pairs(hi=hi, lo=QUEUE_MIN_BITS):
        i, j = sc.pairs[k]
        a, b = sorted((ads[i].id, ads[j].id))
        if (a, b) in decided:
            continue
        rows.append((ads[i].platform != ads[j].platform, float(sc.odds[k]), a, b, sc.model.explain(sc.levels[k])))
    rows.sort(key=lambda t: (not t[0], -t[1]))
    return [(a, b, score, ev) for _, score, a, b, ev in rows[:QUEUE_MAX]]


def run(pool, *, dry_run: bool = False) -> dict:
    ads = repository.load_ads(pool)
    sc = score(ads)
    decided = repository.load_decisions(pool)
    used = apply_decisions(sc, ads, decided)
    groups = group_all(sc)
    queue = queue_rows(sc, ads, HI, decided)
    cross = sum(1 for _, g in groups if len({ads[i].platform for i in g}) > 1)
    out = {"ads": len(ads), "candidate_pairs": len(sc.pairs), "clusters": len(groups), "cross_portal": cross,
           "ads_in_clusters": sum(len(g) for _, g in groups), "review_pairs": len(queue), "human_decisions_applied": used,
           "sizes": dict(Counter(len(g) for _, g in groups)), "prior": round(sc.model.prior, 4), "used_default_model": sc.used_default}
    if not dry_run:
        repository.save_clusters(pool, [(ads[c].id, [ads[i].id for i in g]) for c, g in groups])
        repository.save_pairs(pool, queue, MODEL_VERSION)
    log.info("dedup: %s", out)
    return out


if __name__ == "__main__":
    from leads.db import get_pool
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    logging.basicConfig(level=logging.INFO)
    print(run(get_pool(), dry_run=ap.parse_args().dry_run))
