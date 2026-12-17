"""Blocking: choose which pairs are worth comparing at all.

Comparing every pair of n ads costs n^2/2 (10,000 ads = 50 million pairs). Two ads can only
be the same property if they share something, so we compare only pairs that share at least one
of three keys, each tried in its own pass; a pair found by any pass is kept.

  1. phone      same seller number, same purpose and category
  2. map cell   same ~450 m grid cell (two grids shifted by half a cell, so a pair sitting on
                a cell edge is still caught), same purpose and category
  3. locality   same normalised area name in the same city, same purpose and category
  4. rare word  a word that only 2-10 ads in the whole data set use (a street, a plot number,
                a project name): finds pairs with no phone, no map pin and a differently
                spelled area, which the other passes cannot

Inside a block, ads are sorted by size and only compared with neighbours of similar size
(sorted-neighbourhood method), so one large block cannot explode quadratically. The passes
are deliberately different: a portal with no phone or no map pin is still found by the others.
"""

from __future__ import annotations

from collections import defaultdict

from leads.dedup.model import Ad, norm_text, tokens

RARE_MIN, RARE_MAX = 2, 10   # a word used by this many ads is specific enough to block on
RARE_PER_AD = 6

CELL_DEG = 0.004          # ~445 m of latitude
MAX_NEIGHBOURS = 40       # per ad, inside one block
SMALL_BLOCK = 25          # blocks this small are compared all-against-all


def _window_pairs(block: list[int], ads: list[Ad], size_tol: float) -> set[tuple[int, int]]:
    out: set[tuple[int, int]] = set()
    if len(block) < 2:
        return out
    if len(block) <= SMALL_BLOCK:
        for x in range(len(block)):
            for y in range(x + 1, len(block)):
                out.add((min(block[x], block[y]), max(block[x], block[y])))
        return out
    sized = sorted((i for i in block if ads[i].size_sqft), key=lambda i: ads[i].size_sqft)
    for x, i in enumerate(sized):
        si = ads[i].size_sqft
        for k in range(x + 1, min(x + 1 + MAX_NEIGHBOURS, len(sized))):
            j = sized[k]
            if ads[j].size_sqft > si * (1 + size_tol):
                break
            out.add((min(i, j), max(i, j)))
    return out


def _rare_blocks(ads: list[Ad]) -> dict:
    toks = [set(tokens(a.text)) for a in ads]
    df: dict[str, int] = defaultdict(int)
    for t in toks:
        for w in t:
            df[w] += 1
    blocks: dict = defaultdict(list)
    for i, a in enumerate(ads):
        rare = sorted((w for w in toks[i] if RARE_MIN <= df[w] <= RARE_MAX and not w.isdigit()), key=lambda w: df[w])
        for w in rare[:RARE_PER_AD]:
            blocks[(a.purpose, a.category, w)].append(i)
    return blocks


def _passes(ads: list[Ad]):
    phone, cell_a, cell_b, loc = (defaultdict(list) for _ in range(4))
    for i, a in enumerate(ads):
        base = (a.purpose, a.category)
        if a.phone_hash:
            phone[base + (a.phone_hash,)].append(i)
        if a.lat is not None and a.lng is not None:
            cell_a[base + (round(a.lat / CELL_DEG), round(a.lng / CELL_DEG))].append(i)
            cell_b[base + (round(a.lat / CELL_DEG + 0.5), round(a.lng / CELL_DEG + 0.5))].append(i)
        nl = norm_text(a.locality)
        if nl:
            loc[base + (norm_text(a.city), nl)].append(i)
    # the phone pass allows a wide size gap: a seller's number is strong evidence by itself
    return (("phone", phone, 0.30), ("map", cell_a, 0.10), ("map", cell_b, 0.10), ("locality", loc, 0.10),
            ("rare word", _rare_blocks(ads), 0.30))


def candidate_pairs(ads: list[Ad]) -> tuple[set[tuple[int, int]], dict[str, int]]:
    """(pairs of indices i < j, how many pairs each pass found)."""
    pairs: set[tuple[int, int]] = set()
    found: dict[str, int] = defaultdict(int)
    for name, blocks, tol in _passes(ads):
        for block in blocks.values():
            got = _window_pairs(block, ads, tol)
            found[name] += len(got)
            pairs |= got
    return pairs, dict(found)
