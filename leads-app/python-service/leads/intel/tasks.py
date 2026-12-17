"""intel.refresh_market: after every finished crawl run, and daily at 06:00 PKT as a backstop."""

import logging

from celery_app import app
from leads.db import get_pool
from leads.geo.resolver import run as resolve_localities
from leads.intel.service import refresh

log = logging.getLogger(__name__)


@app.task(name="intel.refresh_market", queue="intel", acks_late=True)
def refresh_market(backfill_days: int = 0):
    g = resolve_localities(get_pool())  # ads from OLX / iLaan / Graana only carry area text; the market groups by area
    log.info("locality resolver: %d matched of %d new", g.matched, g.seen)
    r = refresh(get_pool(), backfill_days=backfill_days)
    app.send_task("ml.score", queue="intel")  # predictions follow the fresh baselines
    log.info("market refresh: days=%s snapshots=%s signals=%s labels=%s", r.days, r.snapshots, r.signals, r.labels)
    return {"days": r.days, "snapshots": r.snapshots, "signals": r.signals, "labels": r.labels}
