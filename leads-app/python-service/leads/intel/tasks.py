"""intel.refresh_market: after every finished crawl run, and daily at 06:00 PKT as a backstop."""

import logging

from celery_app import app
from leads.db import get_pool
from leads.intel.service import refresh

log = logging.getLogger(__name__)


@app.task(name="intel.refresh_market", queue="intel", acks_late=True)
def refresh_market(backfill_days: int = 0):
    r = refresh(get_pool(), backfill_days=backfill_days)
    app.send_task("ml.score", queue="intel")  # predictions follow the fresh baselines
    log.info("market refresh: days=%s snapshots=%s signals=%s labels=%s", r.days, r.snapshots, r.signals, r.labels)
    return {"days": r.days, "snapshots": r.snapshots, "signals": r.signals, "labels": r.labels}
