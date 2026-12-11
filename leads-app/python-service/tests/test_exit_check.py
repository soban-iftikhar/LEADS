"""Exit tracker: verdicts, two-step confirmation of redirects, block circuit breaker, DB writes."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from leads.lifecycle import exit_check as ec
from leads.lifecycle.exit_check import Fetched, Target

T = Target("m1", "zameen", "47110", "https://www.zameen.com/Property/g13_house-47110-1.html", "s1", "zameen")


@pytest.mark.parametrize("page,verdict", [
    (None, "unknown"),
    (Fetched(403, T.url, ""), "unknown"),
    (Fetched(503, T.url, ""), "unknown"),
    (Fetched(200, T.url, "<title>Just a moment...</title>"), "unknown"),
    (Fetched(404, T.url, ""), "gone"),
    (Fetched(410, T.url, ""), "gone"),
    (Fetched(200, T.url, "<h2>This ad is no longer available</h2>"), "gone"),
    (Fetched(200, T.url, "<p>This property has been sold</p>"), "gone"),
    (Fetched(200, "https://www.zameen.com/Homes/Islamabad-3-1.html", "<html>search</html>"), "moved"),
    (Fetched(200, "https://www.zameen.com/Property/new-slug-47110-1.html", "<html>ad</html>"), "alive"),
    (Fetched(200, T.url, "<html>" + "x" * 100 + "listing</html>"), "alive"),
])
def test_classify(page, verdict):
    assert ec.classify(T, page) == verdict


def _seed(pool, n, platform="zameen", checked_days_ago=5):
    ids = []
    old = datetime.now(UTC) - timedelta(days=checked_days_ago)
    with pool.connection() as conn, conn.transaction():
        for i in range(n):
            mid, src = str(uuid.uuid4()), str(uuid.uuid4())
            conn.execute(
                """INSERT INTO master.listings (id, platform, external_id, url, title, category, purpose, price_raw,
                   price_pkr, size_raw, size_value, size_unit, size_sqft, city, locality, location_text, listed_at,
                   listed_at_precision, scraped_at, content_hash, source_row_id, source_schema, last_checked_at)
                   VALUES (%s, %s, %s, %s, 't', 'house', 'sale', 'x', 1, 'x', 1, 'marla', 225, 'Islamabad', 'x', 'x',
                   %s, 'exact', %s, 'h', %s, %s, %s)""",
                (mid, platform, f"ext{i}", f"https://www.{platform}.com/Property/x-ext{i}-1.html", old, old, src, platform, old))
            ids.append(mid)
    return ids


def _status(pool, mid):
    with pool.connection() as conn:
        return conn.execute("SELECT status, exited_at IS NOT NULL FROM master.listings WHERE id = %s", (mid,)).fetchone()


def test_run_marks_gone_and_confirms_moved_on_second_check(db):
    a, b, c = _seed(db, 3)
    pages = {"ext0": Fetched(404, "", ""), "ext1": Fetched(200, "https://www.zameen.com/Homes/x.html", "search"),
             "ext2": Fetched(200, "", "ad page")}

    def fetch(url):
        key = url.split("-")[1]
        p = pages[key]
        return Fetched(p.status, p.url or url, p.text)

    r = ec.run(db, ["zameen"], per_platform=10, fetch=fetch, pace=lambda p: 0, sleep=lambda s: None)
    assert (r.checked, r.exited, r.moved_pending, r.alive) == (3, 1, 1, 1)
    assert _status(db, a) == ("exited", True)
    assert _status(db, b) == ("active", False)       # one redirect is not enough
    assert _status(db, c) == ("active", False)

    # second redirect a day later confirms the exit
    with db.connection() as conn:
        conn.execute("UPDATE master.listing_events SET at = at - interval '2 days' WHERE type = 'EXIT_SUSPECT'")
        conn.execute("UPDATE master.listings SET last_checked_at = now() - interval '4 days' WHERE id = %s", (b,))
    r2 = ec.run(db, ["zameen"], per_platform=10, fetch=fetch, pace=lambda p: 0, sleep=lambda s: None)
    assert r2.checked == 1 and r2.exited == 1 and _status(db, b) == ("exited", True)


def test_blocked_portal_is_skipped_and_nothing_marked(db):
    ids = _seed(db, 8)
    r = ec.run(db, ["zameen"], per_platform=10, fetch=lambda u: Fetched(403, u, ""), pace=lambda p: 0, sleep=lambda s: None)
    assert r.unknown == ec.BLOCK_LIMIT and r.skipped_platforms == ["zameen"] and r.exited == 0
    assert all(_status(db, i) == ("active", False) for i in ids)


def test_recently_seen_listings_are_not_rechecked(db):
    _seed(db, 2, checked_days_ago=1)
    r = ec.run(db, ["zameen"], per_platform=10, fetch=lambda u: Fetched(404, u, ""), pace=lambda p: 0, sleep=lambda s: None)
    assert r.checked == 0
