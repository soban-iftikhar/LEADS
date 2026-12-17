"""Measure duplicate detection against known ground truth.

    python -m leads.dedup.evaluate                     # defaults: 6000 properties
    python -m leads.dedup.evaluate --n 20000 --seed 3  # scale check

What it reports, and why each number is there:
  blocking     pair completeness (true duplicate pairs that survive blocking: the ceiling on
               recall) and reduction ratio (share of all n^2/2 pairs we never have to compare)
  threshold    chosen on one synthetic draw (--tune-seed) and applied to another (--test-seed),
               so the headline numbers are not tuned on the data they are reported on
  quality      pairwise precision / recall / F1 of the final groups, and B-cubed precision/recall
  baselines    simple rules on the same candidate pairs: what a plain "same phone" would give
  ablation     F1 when one field is ignored: which evidence the model actually relies on
  calibration  predicted probability vs how often those pairs really are duplicates
  EM vs oracle F1 when parameters are learned without labels vs from the true labels
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from itertools import combinations

import numpy as np

from leads.dedup.compare import FIELDS
from leads.dedup.match import HI, LO, Scored, score
from leads.dedup.model import Ad
from leads.dedup.synth import generate


def true_pairs(ads: list[Ad]) -> set[tuple[int, int]]:
    by: dict[str, list[int]] = defaultdict(list)
    for i, a in enumerate(ads):
        by[a.truth].append(i)
    return {(i, j) for g in by.values() for i, j in combinations(sorted(g), 2)}


def prf(pred: set, truth: set) -> tuple[float, float, float]:
    tp = len(pred & truth)
    p = tp / len(pred) if pred else 1.0
    r = tp / len(truth) if truth else 1.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def group_pairs(groups: list[list[int]]) -> set[tuple[int, int]]:
    return {(i, j) for g in groups if len(g) > 1 for i, j in combinations(sorted(g), 2)}


def bcubed(groups: list[list[int]], ads: list[Ad]) -> tuple[float, float]:
    pred = {i: g for g in groups for i in g}
    truth: dict[str, list[int]] = defaultdict(list)
    for i, a in enumerate(ads):
        truth[a.truth].append(i)
    p = r = 0.0
    for i, a in enumerate(ads):
        g, t = pred[i], truth[a.truth]
        both = len(set(g) & set(t))
        p += both / len(g)
        r += both / len(t)
    return p / len(ads), r / len(ads)


SWEEP = (2, 4, 6, 8, 10, 12, 15, 18, 22, 28)


def sweep(sc: Scored, truth: set, min_precision: float) -> tuple[list[dict], float]:
    """Merge threshold vs quality of the resulting groups, and the best threshold: highest F1 among those whose
    group precision is at least `min_precision` (a wrong merge costs more than a missed one: it hides a listing)."""
    rows = []
    for hi in SWEEP:
        p, r, f1 = prf(group_pairs(sc.groups(hi, LO)), truth)
        rows.append({"hi": hi, "precision": p, "recall": r, "f1": f1, "review": int(((sc.odds >= LO) & (sc.odds < hi)).sum())})
    ok = [x for x in rows if x["precision"] >= min_precision] or rows
    return rows, max(ok, key=lambda x: x["f1"])["hi"]


EDGES = (-8, -4, 0, 4, 8, 12, 16)


def calibration(odds: np.ndarray, y: np.ndarray) -> tuple[list[tuple[str, float, float, int]], float]:
    """Pairs bucketed by score: the model's mean probability vs the share that really are duplicates."""
    prob = 1 / (1 + np.exp2(-np.clip(odds, -60, 60)))
    idx = np.digitize(odds, EDGES)
    names = ["< -8"] + [f"{a}..{b}" for a, b in zip(EDGES, EDGES[1:], strict=False)] + [f"> {EDGES[-1]}"]
    rows, ece = [], 0.0
    for b, name in enumerate(names):
        m = idx == b
        if m.any():
            rows.append((name, float(prob[m].mean()), float(y[m].mean()), int(m.sum())))
            ece += m.sum() * abs(prob[m].mean() - y[m].mean())
    return rows, float(ece / len(prob))


def baselines(sc: Scored) -> dict[str, set[tuple[int, int]]]:
    ix = {f: c for c, f in enumerate(FIELDS)}
    lv = sc.levels
    out: dict[str, set] = {"same phone": set(), "same phone + size within 5%": set(), "hand rule (no phone)": set()}
    for r, pair in enumerate(sc.pairs):
        ph, size, price, geo, loc, txt = (lv[r, ix[k]] for k in ("phone", "size", "price", "geo", "locality", "text"))
        if ph == 1:
            out["same phone"].add(pair)
            if size >= 2:
                out["same phone + size within 5%"].add(pair)
        if size >= 2 and price >= 2 and (geo >= 2 or loc == 1) and txt >= 2:
            out["hand rule (no phone)"].add(pair)
    return out


def run(n: int, tune_seed: int, test_seed: int, min_precision: float) -> str:
    out: list[str] = []
    add = out.append

    tune = generate(n, tune_seed)
    st = score(tune)
    _, hi = sweep(st, true_pairs(tune), min_precision)
    add(f"threshold: chosen on a separate draw (seed {tune_seed}) as the best F1 with group precision >= {min_precision:.0%}: "
        f"merge at log-odds >= {hi:g} bits (shipped default {HI:g})")

    ads = generate(n, test_seed)
    sc = score(ads)
    truth = true_pairs(ads)
    y = np.array([ads[i].truth == ads[j].truth for i, j in sc.pairs])
    total_pairs = len(ads) * (len(ads) - 1) // 2
    add(f"\nDATA  seed {test_seed}: {len(ads)} ads, {len({a.truth for a in ads})} real properties, "
        f"{len(truth)} true duplicate pairs, {int(sum(1 for a in ads if a.truth.startswith('S')))} sibling-unit ads (hard negatives)")
    add("\nBLOCKING")
    add(f"  candidate pairs            {len(sc.pairs):>12,} of {total_pairs:,} possible")
    add(f"  reduction ratio            {1 - len(sc.pairs) / total_pairs:>12.4%}")
    add(f"  pair completeness (recall ceiling) {len(set(sc.pairs) & truth) / len(truth):>6.1%}")
    add(f"  pairs found per pass       {sc.blocking}")
    add("  time: " + ", ".join(f"{k} {v:.1f}s" for k, v in sc.seconds.items()))

    add("\nLEARNED PARAMETERS (EM, no labels)   prior duplicate rate "
        f"{sc.model.prior:.3f}, converged in {sc.model.iterations} iterations")
    add("  field     level weights in bits, worst -> best agreement")
    for f in FIELDS:
        add(f"  {f:<9} " + "  ".join(f"{w:+6.1f}" for w in sc.model.weights(f)))

    def report(label: str, groups: list[list[int]]) -> tuple[float, float, float]:
        p, r, f1 = prf(group_pairs(groups), truth)
        bp, br = bcubed(groups, ads)
        add(f"  {label:<34} P {p:6.1%}  R {r:6.1%}  F1 {f1:6.1%}   B3 P {bp:6.1%} R {br:6.1%}")
        return p, r, f1

    add("\nQUALITY  (pairs inside the final groups vs true pairs; recall counts pairs blocking missed)")
    final = report(f"this model, merge at {hi:.1f} bits", sc.groups(hi, LO))
    report(f"this model, shipped default {HI:g} bits", sc.groups(HI, LO))
    band = (sc.odds >= LO) & (sc.odds < hi)
    review = int(band.sum())
    add(f"  pairs sent to human review ({LO:g} <= bits < {hi:.1f}): {review}, of which truly duplicates "
        f"{int(y[band].sum())}")
    add("  baselines on the same candidate pairs:")
    for name, pred in baselines(sc).items():
        p, r, f1 = prf(pred, truth)
        add(f"  {name:<34} P {p:6.1%}  R {r:6.1%}  F1 {f1:6.1%}")

    rows, _ = sweep(sc, truth, min_precision)
    add("\nTHRESHOLD SWEEP  (the trade-off: higher = fewer wrong merges, more pairs left for human review)")
    add("  merge at   precision   recall      F1   pairs in review")
    for x in rows:
        add(f"  {x['hi']:>5} bits   {x['precision']:>7.1%}  {x['recall']:>7.1%}  {x['f1']:>6.1%}   {x['review']:>8}")
    add("\nABLATION  (ignore one field, same model; F1 of final groups)")
    for f in FIELDS:
        p, r, f1 = prf(group_pairs(sc.groups(hi, LO, frozenset({f}))), truth)
        add(f"  without {f:<9} P {p:6.1%}  R {r:6.1%}  F1 {f1:6.1%}   (delta F1 {f1 - final[2]:+.1%})")

    rows, ece = calibration(sc.odds, y)
    add(f"\nCALIBRATION  expected calibration error {ece:.3f}   (score bucket in bits: predicted vs actual duplicate share)")
    for name, pm, am, cnt in rows:
        add(f"  score {name:>8}  predicted {pm:5.2f}  actual {am:5.2f}  n={cnt}")

    oracle = score(ads, labels={p: int(v) for p, v in zip(sc.pairs, y.tolist(), strict=True)})
    _, o_hi = sweep(oracle, truth, min_precision)
    oracle_f1 = prf(group_pairs(oracle.groups(o_hi, LO)), truth)[2]
    add(f"\nEM vs ORACLE  F1 with parameters learned from labels: {oracle_f1:.1%}; "
        f"without any labels (EM): {final[2]:.1%}")
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=6000, help="real properties to generate")
    ap.add_argument("--tune-seed", type=int, default=11)
    ap.add_argument("--test-seed", type=int, default=29)
    ap.add_argument("--min-precision", type=float, default=0.85)
    a = ap.parse_args()
    print(run(a.n, a.tune_seed, a.test_seed, a.min_precision))


if __name__ == "__main__":
    main()
