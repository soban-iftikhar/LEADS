"""Anti-block downloader middlewares.

Why portals returned 403: requests went out with Python's OpenSSL TLS fingerprint,
Firefox-style headers and a Chrome User-Agent. Bot protection compares those three
and they disagreed. The fix sends every request with one consistent, real browser
fingerprint (curl_cffi via scrapy-impersonate), routes through an optional proxy
pool, and treats a block as a block: back off, switch proxy, retry, then fail loudly
so the run is marked degraded instead of silently saving nothing.

Order (DOWNLOADER_MIDDLEWARES in settings.py):
  ImpersonateMiddleware 545  - after UserAgentMiddleware (500) so it can drop its UA
  ProxyPoolMiddleware   548  - before HttpProxyMiddleware (750), which reads meta["proxy"]
  BlockDetectionMiddleware 590 - process_response runs before RetryMiddleware (550)
"""

from __future__ import annotations

import asyncio
import itertools
import re

from scrapy.exceptions import IgnoreRequest

# Headers the impersonated browser must set itself. A hand-written value here
# (e.g. Accept-Encoding without br, an old UA) is exactly what gives the bot away.
_BROWSER_OWNED_HEADERS = (b"User-Agent", b"Accept-Encoding", b"Connection", b"Accept-Language")

BLOCK_STATUSES = frozenset({403, 429, 503})

# Challenge pages served with 200 (Cloudflare, PerimeterX, Akamai, DataDome, generic captcha).
_CHALLENGE_RE = re.compile(
    rb"cf-chl|challenge-platform|Just a moment\.\.\.|Attention Required!|px-captcha|"
    rb"_pxCaptcha|Access Denied</title>|captcha-delivery\.com|g-recaptcha",
    re.IGNORECASE,
)
# Real listing pages are large; challenge pages are small. Only scan small bodies so a
# listing that mentions "captcha" in a description is never treated as a block.
_CHALLENGE_MAX_BYTES = 60_000


def is_blocked(status: int, body: bytes) -> str | None:
    """Returns a short reason when the response is a block, else None."""
    if status in BLOCK_STATUSES:
        return f"HTTP {status}"
    if status == 200 and len(body) < _CHALLENGE_MAX_BYTES and _CHALLENGE_RE.search(body):
        return "challenge page"
    return None


class ImpersonateMiddleware:
    def __init__(self, browser: str):
        self.browser = browser

    @classmethod
    def from_crawler(cls, crawler):
        from leads.settings import get_settings
        return cls(get_settings().scraper_impersonate.strip())

    def process_request(self, request, spider=None):
        if not self.browser or request.meta.get("impersonate") is False:
            return None
        request.meta.setdefault("impersonate", self.browser)
        for header in _BROWSER_OWNED_HEADERS:
            request.headers.pop(header, None)
        return None


class ProxyPoolMiddleware:
    """Round-robin proxy per request; a blocked request is retried on the next proxy."""

    def __init__(self, pool: list[str]):
        self.pool = pool
        self._cycle = itertools.cycle(pool) if pool else None

    @classmethod
    def from_crawler(cls, crawler):
        from leads.settings import get_settings
        return cls(get_settings().scraper_proxy_pool)

    def next_proxy(self) -> str | None:
        return next(self._cycle) if self._cycle else None

    def process_request(self, request, spider=None):
        if self._cycle and "proxy" not in request.meta:
            request.meta["proxy"] = self.next_proxy()
        return None


class BlockDetectionMiddleware:
    def __init__(self, max_retries: int, backoff: float):
        self.max_retries = max_retries
        self.backoff = backoff

    @classmethod
    def from_crawler(cls, crawler):
        from leads.settings import get_settings
        s = get_settings()
        return cls(s.scraper_block_retries, s.scraper_block_backoff_seconds)

    async def process_response(self, request, response, spider):
        reason = is_blocked(response.status, response.body)
        if reason is None:
            return response
        if request.meta.get("allow_block_status"):
            return response

        attempt = request.meta.get("block_retries", 0)
        spider.crawler.stats.inc_value(f"antiblock/{spider.name}/blocked")
        if attempt >= self.max_retries:
            spider.crawler.stats.inc_value(f"antiblock/{spider.name}/gave_up")
            if hasattr(spider, "blocked_count"):
                spider.blocked_count += 1
            raise IgnoreRequest(f"blocked by portal ({reason}) after {attempt} retries: {request.url}")

        # Exponential backoff. CONCURRENT_REQUESTS is 1, so this pauses the whole crawl,
        # which is the point: hammering a portal that just blocked us extends the block.
        delay = self.backoff * (2 ** attempt)
        spider.logger.warning(f"[{spider.name}] {reason} on {request.url}; retry {attempt + 1} in {delay:.0f}s")
        await asyncio.sleep(delay)

        meta = {**request.meta, "block_retries": attempt + 1}
        meta.pop("proxy", None)  # ProxyPoolMiddleware assigns the next proxy
        meta.pop("download_slot", None)
        return request.replace(meta=meta, dont_filter=True)
