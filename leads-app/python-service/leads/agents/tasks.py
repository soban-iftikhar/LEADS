"""Scheduled outreach work (SPEC_00 5.3). Job-driven work (campaign start, replies, invites) runs
through leads.jobs.tasks.run_job instead."""

import logging
from datetime import UTC, datetime

from celery_app import app
from leads.agents import billing, campaign
from leads.db import get_pool
from leads.messaging import sender

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


@app.task(name="agents.campaign_tick", soft_time_limit=840)
def campaign_tick():
    """Every 15 minutes in the day: plan and queue the next messages of every running campaign."""
    return campaign.tick(get_pool(), _now())


@app.task(name="agents.no_reply_sweep")
def no_reply_sweep():
    return campaign.no_reply_sweep(get_pool(), _now())


@app.task(name="messaging.flush_queue", soft_time_limit=110)
def flush_queue():
    """Every 2 minutes: send what is queued for the WhatsApp Cloud API."""
    return sender.flush(get_pool(), _now())


@app.task(name="billing.close_expired_orders")
def close_expired_orders():
    """Daily: end packages whose 60-day window closed (cashback for missed leads), warn those ending soon."""
    now = _now()
    with get_pool().connection() as conn, conn.transaction():
        closed = billing.close_expired(conn, now)
        warned = billing.warn_ending(conn, now)
    log.info("orders closed %s, ending notices %s", closed, warned)
    return {"closed": closed, "warned": warned}
