"""dedup.run: after every market refresh, so prices are compared one listing per property."""

from celery_app import app
from leads.db import get_pool
from leads.dedup.service import run


@app.task(name="dedup.run", queue="intel", acks_late=True)
def dedup_run():
    return run(get_pool())
