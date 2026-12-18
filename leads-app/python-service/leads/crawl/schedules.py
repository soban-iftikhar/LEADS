"""Crawl schedules made in the admin panel (config.crawl_schedules, DR-61).

Every minute, beat calls queue_due: each active schedule whose next_run_at has passed becomes one
CRAWL_MANUAL request in ops.job_requests, carrying the schedule's sources and options, and its next
run moves on. The request is then started like any Crawl now press (leads.jobs.tasks), so a
schedule and a button press run exactly the same way.

A run missed by more than MISSED_AFTER (the crawler service was off) is not made up: the schedule
just moves to its next time. Otherwise every schedule would fire at once when the service comes
back, and the nightly crawl's catch-up already covers the gap.

next_run mirrors src/lib/admin/schedule.ts: Karachi time (UTC+5, no daylight saving); the hourly
rules run on the hour, on multiples of their step from midnight, the daily one at 03:00.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from psycopg.types.json import Jsonb

TZ = timedelta(hours=5)
MISSED_AFTER = timedelta(hours=1)
STEP_HOURS = {"EVERY_2H": 2, "EVERY_3H": 3, "EVERY_6H": 6}


def next_run(repeat: str, now: datetime) -> datetime:
    """The next run strictly after `now` (an aware datetime), as UTC."""
    local = now.astimezone(UTC).replace(tzinfo=None) + TZ
    day_start = local.replace(hour=0, minute=0, second=0, microsecond=0)
    if repeat == "DAILY_3AM":
        today = day_start + timedelta(hours=3)
        nxt = today if local < today else today + timedelta(days=1)
    else:
        step = timedelta(hours=STEP_HOURS.get(repeat, 6))
        nxt = day_start + ((local - day_start) // step + 1) * step
    return (nxt - TZ).replace(tzinfo=UTC)


def still_due(due: datetime, now: datetime) -> bool:
    """Run a due schedule only if it is not long overdue (see MISSED_AFTER)."""
    return now - due <= MISSED_AFTER


def options_of(city, category, purpose, max_listings, window_hours) -> dict:
    """What to crawl, in the form runs.spider_command reads. window_hours None means every page."""
    return {"city": city, "category": category, "purpose": purpose, "max_listings": max_listings,
            "window_hours": window_hours}


DUE_SQL = """SELECT id::text, name, portals, repeat, city, category, purpose, max_listings, window_hours, next_run_at
FROM config.crawl_schedules
WHERE active AND archived_at IS NULL AND next_run_at <= %s
ORDER BY next_run_at
FOR UPDATE SKIP LOCKED"""

REQUEST_SQL = """INSERT INTO ops.job_requests (type, payload, dedupe_key)
VALUES ('CRAWL_MANUAL', %s, %s)
ON CONFLICT (dedupe_key) DO NOTHING"""


def queue_due(pool, now: datetime | None = None) -> int:
    """Turn every due schedule into a crawl request; returns how many were queued (skipped ones aren't counted)."""
    now = now or datetime.now(UTC)
    queued = 0
    with pool.connection() as conn, conn.transaction():
        for sid, name, portals, repeat, city, category, purpose, max_listings, window_hours, due in conn.execute(DUE_SQL, (now,)).fetchall():
            if not still_due(due, now):
                conn.execute("UPDATE config.crawl_schedules SET next_run_at = %s WHERE id = %s", (next_run(repeat, now), sid))
                continue
            payload = {"portals": list(portals or []), "scheduleId": sid, "schedule": name, "requestedFrom": "schedule",
                       "options": options_of(city, category, purpose, max_listings, window_hours)}
            # one request per schedule and due time, however often beat looks
            conn.execute(REQUEST_SQL, (Jsonb(payload), f"schedule:{sid}:{due.isoformat()}"))
            conn.execute("UPDATE config.crawl_schedules SET next_run_at = %s, last_run_at = %s WHERE id = %s",
                         (next_run(repeat, now), now, sid))
            queued += 1
    return queued
