"""lifecycle.check_exits: daily, off the crawl's hours, on the crawl queue."""

import logging

from celery_app import app
from leads.db import get_pool
from leads.lifecycle import exit_check
from leads.settings import get_settings

log = logging.getLogger(__name__)
PLATFORMS = ("zameen", "olx", "graana", "ilaan")


@app.task(name="lifecycle.check_exits", queue="crawl", acks_late=True, soft_time_limit=3 * 3600)
def check_exits(per_platform: int | None = None):
    from leads_scraper.regions import requests_per_minute

    s = get_settings()
    r = exit_check.run(
        get_pool(), PLATFORMS,
        per_platform=per_platform or s.exit_check_per_platform,
        fetch=exit_check.default_fetcher(s.scraper_impersonate, s.scraper_proxy_pool),
        pace=lambda p: 60.0 / max(1, requests_per_minute(p)),
    )
    log.info("exit check: %s", r)
    return r.__dict__
