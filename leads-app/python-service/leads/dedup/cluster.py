"""From scored pairs to groups of ads.

Taking the transitive closure of "A matches B" is dangerous: A~B and B~C merge A and C even
when A and C clearly differ, and one wrong edge can fuse two unrelated properties. So pairs are
merged strongest first, and a merge is refused when
  * the combined group would exceed MAX_SIZE ads (a property is rarely posted more than that), or
  * any already-scored pair across the two groups scores below `lo`
    (direct evidence that something in one group is NOT the same as something in the other).
"""

from __future__ import annotations

MAX_SIZE = 8


def cluster(n: int, scored: dict[tuple[int, int], float], hi: float, lo: float,
            max_size: int = MAX_SIZE) -> list[list[int]]:
    """Groups of indices (singletons included) from pair scores (posterior log-odds)."""
    parent = list(range(n))
    members: dict[int, list[int]] = {i: [i] for i in range(n)}

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for (i, j), p in sorted(scored.items(), key=lambda kv: -kv[1]):
        if p < hi:
            break
        a, b = find(i), find(j)
        if a == b or len(members[a]) + len(members[b]) > max_size:
            continue
        if any(scored.get((min(x, y), max(x, y)), float('inf')) < lo for x in members[a] for y in members[b]):
            continue
        parent[b] = a
        members[a] += members.pop(b)
    return list(members.values())


def canonical(group: list[int], ads) -> int:
    """The copy we keep as the face of the property: most complete, then most recently seen."""
    return max(group, key=lambda i: (ads[i].completeness, ads[i].seen_at.timestamp() if ads[i].seen_at else 0, ads[i].id))
