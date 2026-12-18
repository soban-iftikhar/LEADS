"""Bridge from the web app to Celery (SPEC_00 section 1.2).

The web app never calls Python directly: it inserts an ops.job_requests row and this task, run by
beat every 10 seconds, claims due rows and starts the matching work. A manual crawl starts inline;
every other job runs as jobs.run on the queue its type belongs to, and records how it ended.
"""

import logging
import socket
from collections.abc import Callable
from datetime import UTC, datetime

from psycopg.types.json import Jsonb

from celery_app import app
from leads.crawl.tasks import start_run
from leads.db import get_pool
from leads.jobs.errors import JobSkipped

log = logging.getLogger(__name__)

# job type -> Celery queue (SPEC_00 5.3). CRAWL_MANUAL starts inline. Types missing here
# (CRAWL_PROBE, RECOMPUTE_INTEL) have no worker yet and stay PENDING.
QUEUES = {
    "CAMPAIGN_START": "agents",
    "CAMPAIGN_PAUSE": "agents",
    "PROSPECT_START": "agents",
    "CLASSIFY_MESSAGE": "agents",
    "SEND_MESSAGE": "messaging",
}
HANDLED = ("CRAWL_MANUAL", *QUEUES)
STALE_MINUTES = 30  # a job RUNNING this long lost its worker: it is claimed again


def _paused(pool, payload: dict, now: datetime) -> dict:
    # nothing to stop: senders skip campaigns that aren't RUNNING, and the web app already set PAUSED
    return {"paused": payload.get("campaignId")}


def handlers() -> dict[str, Callable]:
    from leads.agents import campaign, classifier, prospect, replies

    return {
        "CAMPAIGN_START": campaign.start,
        "CAMPAIGN_PAUSE": _paused,
        "PROSPECT_START": prospect.start,
        "CLASSIFY_MESSAGE": classifier.classify,
        "SEND_MESSAGE": replies.send,
    }


RETRY_SQL = """UPDATE ops.job_requests
    SET status = CASE WHEN attempts < max_attempts THEN 'PENDING'::ops."JobStatus" ELSE 'FAILED'::ops."JobStatus" END,
        run_after = now() + make_interval(mins => power(2, attempts)::int),
        error = %s, locked_at = NULL, locked_by = NULL,
        finished_at = CASE WHEN attempts < max_attempts THEN NULL ELSE now() END
    WHERE id = %s"""


def _retry_later(job_id: str, error: str) -> None:
    with get_pool().connection() as conn:
        conn.execute(RETRY_SQL, (error[:500], job_id))


@app.task(name="jobs.dispatch_requests")
def dispatch_requests(limit: int = 10):
    """Claim pending ops.job_requests rows (written by the web app) and start their tasks."""
    pool = get_pool()
    worker = socket.gethostname()
    with pool.connection() as conn, conn.transaction():
        conn.execute(
            """UPDATE ops.job_requests
               SET status = CASE WHEN attempts < max_attempts THEN 'PENDING'::ops."JobStatus" ELSE 'FAILED'::ops."JobStatus" END,
                   error = CASE WHEN attempts < max_attempts THEN error ELSE 'The worker running it stopped.' END,
                   finished_at = CASE WHEN attempts < max_attempts THEN NULL ELSE now() END,
                   locked_at = NULL, locked_by = NULL
               WHERE status = 'RUNNING' AND locked_at < now() - make_interval(mins => %s)""",
            (STALE_MINUTES,))
        rows = conn.execute(
            """UPDATE ops.job_requests j
               SET status = 'RUNNING', started_at = now(), locked_at = now(), locked_by = %s,
                   attempts = attempts + 1
               WHERE id IN (
                   SELECT id FROM ops.job_requests
                   WHERE status = 'PENDING' AND run_after <= now() AND type::text = ANY(%s)
                   ORDER BY created_at LIMIT %s FOR UPDATE SKIP LOCKED)
               RETURNING id::text, type::text, attempts, payload""", (worker, list(HANDLED), limit)).fetchall()
    for job_id, job_type, attempt, payload in rows:
        if job_type != "CRAWL_MANUAL":
            run_job.apply_async(args=[job_id, attempt], queue=QUEUES[job_type])
            continue
        try:
            # Crawl now names its sources; a schedule also says what to crawl (leads.crawl.schedules)
            payload = payload or {}
            run_id = start_run("manual", portals=payload.get("portals") or None, options=payload.get("options") or None)
            with pool.connection() as conn:
                conn.execute(
                    """UPDATE ops.job_requests SET status = 'DONE', finished_at = now(),
                              payload = payload || %s WHERE id = %s""",
                    (Jsonb({"run_id": run_id}), job_id))
        except Exception as e:  # noqa: BLE001
            log.exception("job %s failed", job_id)
            _retry_later(job_id, str(e))
    return len(rows)


@app.task(name="jobs.run", acks_late=True, soft_time_limit=600)
def run_job(job_id: str, attempt: int):
    """Runs one claimed job. A delivery of an older claim (the job was re-queued since) does nothing."""
    pool = get_pool()
    with pool.connection() as conn:
        row = conn.execute("SELECT type::text, payload, status::text, attempts FROM ops.job_requests WHERE id = %s",
                           (job_id,)).fetchone()
    if not row or row[2] != "RUNNING" or row[3] != attempt:
        return "stale"
    job_type, payload = row[0], row[1] or {}
    try:
        result = handlers()[job_type](pool, payload, datetime.now(UTC))
    except JobSkipped as e:
        with pool.connection() as conn:
            conn.execute(
                """UPDATE ops.job_requests SET status = 'FAILED', error = %s, finished_at = now(), locked_at = NULL, locked_by = NULL
                   WHERE id = %s""", (str(e)[:500], job_id))
        return f"skipped: {e}"
    except Exception as e:  # noqa: BLE001 - retried with backoff, then FAILED
        log.exception("job %s (%s) failed", job_id, job_type)
        _retry_later(job_id, f"{type(e).__name__}: {e}")
        return "failed"
    with pool.connection() as conn:
        conn.execute(
            """UPDATE ops.job_requests SET status = 'DONE', finished_at = now(), error = NULL, locked_at = NULL, locked_by = NULL,
                      payload = payload || %s WHERE id = %s""", (Jsonb({"result": result}), job_id))
    return result
