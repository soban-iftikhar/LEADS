"""Exit tracker: re-checks active listings the daily crawl has not seen for a while and
marks the ones the portal has taken down (sold, rented out or withdrawn).

This is the ground truth for "hot": a listing that leaves the market within 30 days of
appearing. Without it the hot model has nothing to learn from or be checked against.

A check is one GET of the listing's own URL with the browser fingerprint the spiders use.
  gone     -> 404/410, or the page says the ad was removed/sold
  moved    -> 200, but the portal redirected away from the ad (OLX/Graana send removed
              ads to a search page). Needs a second "moved" check >= 1 day later before
              the listing is marked exited, so one odd redirect never ends a listing.
  alive    -> the ad page came back
  unknown  -> blocked, challenged, timeout or 5xx: says nothing, listing left as is

Pace per portal comes from config.portals.requests_per_minute, like the spiders. A
portal that blocks BLOCK_LIMIT checks in a row is skipped for the rest of the run.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import timedelta
from urllib.parse import urlsplit

from psycopg.types.json import Jsonb

log = logging.getLogger(__name__)

RECHECK_AFTER = timedelta(days=3)  # crawl sightings also count as checks (last_checked_at)
CONFIRM_MOVED_AFTER = timedelta(days=1)
BLOCK_LIMIT = 5

_GONE_STATUS = frozenset({404, 410})
_REMOVED_RE = re.compile(
    r"no longer available|is no longer active|ad (?:has been|was) (?:removed|deleted|deactivated)|"
    r"this (?:ad|listing|property) (?:has been|was|is) (?:removed|sold|expired|deactivated)|"
    r"property (?:has been|is) sold|listing (?:not found|has expired)|ad (?:not found|expired)",
    re.IGNORECASE,
)
_CHALLENGE_RE = re.compile(r"cf-chl|challenge-platform|Just a moment\.\.\.|px-captcha|captcha-delivery", re.I)


@dataclass(frozen=True, slots=True)
class Fetched:
    status: int
    url: str  # final URL after redirects
    text: str


@dataclass(frozen=True, slots=True)
class Target:
    id: str
    platform: str
    external_id: str
    url: str
    source_row_id: str
    source_schema: str


@dataclass
class ExitCheckResult:
    checked: int = 0
    alive: int = 0
    exited: int = 0
    moved_pending: int = 0
    unknown: int = 0
    skipped_platforms: list[str] = field(default_factory=list)


def classify(target: Target, page: Fetched | None) -> str:
    """alive | gone | moved | unknown. Pure: no I/O."""
    if page is None or page.status in (403, 429) or page.status >= 500:
        return "unknown"
    if page.status in _GONE_STATUS:
        return "gone"
    if page.status != 200:
        return "unknown"
    head = page.text[:200_000]
    if len(head) < 60_000 and _CHALLENGE_RE.search(head):
        return "unknown"
    if _REMOVED_RE.search(head):
        return "gone"
    if _redirected_away(target.url, page.url, target.external_id):
        return "moved"
    return "alive"


def _redirected_away(original: str, final: str, external_id: str) -> bool:
    a, b = urlsplit(original), urlsplit(final)
    if a.path.rstrip("/") == b.path.rstrip("/"):
        return False
    return external_id not in final  # still on an URL naming the ad = same ad, new slug


def default_fetcher(impersonate: str, proxies: list[str]) -> Callable[[str], Fetched | None]:
    """GET with curl_cffi (same browser fingerprint as the spiders). None on network error."""
    from curl_cffi import requests as cr

    session = cr.Session(impersonate=impersonate or "chrome")
    state = {"i": 0}

    def fetch(url: str) -> Fetched | None:
        proxy = None
        if proxies:
            proxy = proxies[state["i"] % len(proxies)]
            state["i"] += 1
        try:
            r = session.get(url, timeout=30, allow_redirects=True,
                            proxies={"http": proxy, "https": proxy} if proxy else None)
            return Fetched(r.status_code, str(r.url), r.text or "")
        except Exception as e:  # noqa: BLE001 - any network failure is "unknown", never "gone"
            log.warning("exit check fetch failed: %s (%s)", url, e)
            return None

    return fetch


_TARGETS_SQL = """
SELECT id::text, platform, external_id, url, source_row_id::text, source_schema
FROM master.listings
WHERE status = 'active' AND archived_at IS NULL AND platform = %(platform)s
  AND (last_checked_at IS NULL OR last_checked_at < now() - %(recheck)s)
ORDER BY last_checked_at NULLS FIRST
LIMIT %(limit)s
"""

_SCHEMAS = frozenset({"zameen", "olx", "graana", "ilaan"})


def _mark(conn, t: Target, *, exited: bool) -> None:
    if t.source_schema not in _SCHEMAS:  # identifier comes from our own column; still whitelist it
        raise ValueError(f"unexpected source schema {t.source_schema!r}")
    if exited:
        conn.execute("UPDATE master.listings SET status = 'exited', exited_at = now(), last_checked_at = now() "
                     "WHERE id = %s AND status = 'active'", (t.id,))
        conn.execute(f"UPDATE {t.source_schema}.listings SET status = 'exited', exited_at = now(), "  # noqa: S608
                     "last_checked_at = now() WHERE id = %s", (t.source_row_id,))
        conn.execute("INSERT INTO master.listing_events (platform, listing_id, type, old, new) VALUES (%s, %s, 'EXIT', NULL, %s)",
                     (t.platform, t.source_row_id, Jsonb({"master_id": t.id})))
    else:
        conn.execute("UPDATE master.listings SET last_checked_at = now() WHERE id = %s", (t.id,))


def _moved_before(conn, t: Target) -> bool:
    row = conn.execute(
        "SELECT 1 FROM master.listing_events WHERE platform = %s AND listing_id = %s AND type = 'EXIT_SUSPECT' "
        "AND at <= now() - %s AND at > now() - interval '14 days' LIMIT 1",
        (t.platform, t.source_row_id, CONFIRM_MOVED_AFTER)).fetchone()
    return row is not None


def apply(conn, t: Target, verdict: str) -> str:
    """Writes one verdict. Returns what happened: alive | exited | moved_pending | unknown."""
    if verdict == "alive":
        _mark(conn, t, exited=False)
        return "alive"
    if verdict == "gone" or (verdict == "moved" and _moved_before(conn, t)):
        _mark(conn, t, exited=True)
        return "exited"
    if verdict == "moved":
        conn.execute("INSERT INTO master.listing_events (platform, listing_id, type, old, new) "
                     "VALUES (%s, %s, 'EXIT_SUSPECT', NULL, NULL)", (t.platform, t.source_row_id))
        return "moved_pending"
    return "unknown"


def run(pool, platforms: Iterable[str], *, per_platform: int, fetch: Callable[[str], Fetched | None],
        pace: Callable[[str], float], sleep: Callable[[float], None] = time.sleep) -> ExitCheckResult:
    result = ExitCheckResult()
    queues: dict[str, list[Target]] = {}
    with pool.connection() as conn:
        for p in platforms:
            rows = conn.execute(_TARGETS_SQL, {"platform": p, "recheck": RECHECK_AFTER, "limit": per_platform}).fetchall()
            queues[p] = [Target(*r) for r in rows]
    blocked_in_row = dict.fromkeys(queues, 0)
    next_at = dict.fromkeys(queues, 0.0)

    # Round-robin across portals so each one is paced separately and the run ends together.
    while any(queues.values()):
        now = time.monotonic()
        ready = [p for p, q in queues.items() if q and next_at[p] <= now]
        if not ready:
            sleep(max(0.0, min(next_at[p] for p, q in queues.items() if q) - now))
            continue
        for p in ready:
            t = queues[p].pop(0)
            verdict = classify(t, fetch(t.url))
            next_at[p] = time.monotonic() + pace(p)
            with pool.connection() as conn, conn.transaction():
                outcome = apply(conn, t, verdict)
            result.checked += 1
            setattr(result, outcome, getattr(result, outcome) + 1)
            blocked_in_row[p] = blocked_in_row[p] + 1 if outcome == "unknown" else 0
            if blocked_in_row[p] >= BLOCK_LIMIT:
                log.warning("exit check: %s blocked %d times in a row, skipping it this run", p, BLOCK_LIMIT)
                result.skipped_platforms.append(p)
                queues[p] = []
    return result
