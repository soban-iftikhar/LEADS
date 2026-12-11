"""ml.train (weekly) and ml.score (after every market refresh)."""

import logging

from celery_app import app
from leads.db import get_pool
from leads.ml import score, train
from leads.settings import get_settings

log = logging.getLogger(__name__)


@app.task(name="ml.train", queue="intel", acks_late=True, soft_time_limit=2 * 3600)
def train_models():
    s = get_settings()
    r = train.run(get_pool(), s.ml_model_dir, promote=True, report_dir=s.ml_model_dir / "reports")
    log.info("ml train: promoted=%s price_gate=%s hot_gate=%s", r["promoted"], r["price"]["gate"], r["hot"]["gate"])
    if r["promoted"]:
        app.send_task("ml.score", queue="intel")
    return {"promoted": r["promoted"], "price_gate": r["price"]["gate"], "hot_gate": r["hot"]["gate"]}


@app.task(name="ml.score", queue="intel", acks_late=True)
def score_listings():
    n = score.run(get_pool(), get_settings().ml_model_dir)
    log.info("ml score: %d listings", n)
    return n
