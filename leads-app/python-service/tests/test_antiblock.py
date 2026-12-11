"""Anti-block middlewares: unit tests plus one end-to-end crawl through curl_cffi
against a local server that blocks the first requests, then serves the page."""

import asyncio
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
import scrapy
from scrapy.crawler import CrawlerProcess
from scrapy.exceptions import IgnoreRequest
from scrapy.http import HtmlResponse, Request

from leads_scraper.antiblock import (
    BlockDetectionMiddleware,
    ImpersonateMiddleware,
    ProxyPoolMiddleware,
    is_blocked,
)


def _spider():
    return SimpleNamespace(name="zameen", logger=MagicMock(), blocked_count=0,
                           crawler=SimpleNamespace(stats=MagicMock()))


@pytest.mark.parametrize("status,body,expected", [
    (403, b"", "HTTP 403"),
    (429, b"", "HTTP 429"),
    (200, b"<title>Just a moment...</title>", "challenge page"),
    (200, b"<html>listing ... captcha mentioned in text</html>", None),
    (200, b"x" * 70_000 + b"cf-chl", None),  # large real page: never scanned
    (404, b"", None),
])
def test_is_blocked(status, body, expected):
    assert is_blocked(status, body) == expected


def test_impersonate_strips_browser_owned_headers():
    req = Request("https://www.zameen.com/", headers={
        "User-Agent": "old", "Accept-Encoding": "gzip, deflate", "Accept-Language": "en;q=0.5",
        "Referer": "https://www.zameen.com/x"})
    ImpersonateMiddleware("chrome").process_request(req)
    assert req.meta["impersonate"] == "chrome"
    assert b"User-Agent" not in req.headers and b"Accept-Encoding" not in req.headers
    assert req.headers[b"Referer"] == b"https://www.zameen.com/x"  # spider headers kept


def test_impersonate_disabled_or_opted_out():
    req = Request("https://a.pk/", headers={"User-Agent": "ua"})
    ImpersonateMiddleware("").process_request(req)
    assert "impersonate" not in req.meta and req.headers[b"User-Agent"] == b"ua"
    req = Request("https://a.pk/", meta={"impersonate": False})
    ImpersonateMiddleware("chrome").process_request(req)
    assert req.meta["impersonate"] is False


def test_proxy_pool_round_robin_and_direct():
    mw = ProxyPoolMiddleware(["http://p1:1", "http://p2:2"])
    got = []
    for _ in range(3):
        r = Request("https://a.pk/")
        mw.process_request(r)
        got.append(r.meta["proxy"])
    assert got == ["http://p1:1", "http://p2:2", "http://p1:1"]
    r = Request("https://a.pk/")
    ProxyPoolMiddleware([]).process_request(r)
    assert "proxy" not in r.meta


def test_block_retries_then_gives_up():
    mw, spider = BlockDetectionMiddleware(max_retries=2, backoff=0), _spider()
    req = Request("https://www.zameen.com/p", meta={"proxy": "http://p1:1"})
    blocked = HtmlResponse(req.url, status=403, body=b"", request=req)

    retry = asyncio.run(mw.process_response(req, blocked, spider))
    assert isinstance(retry, Request) and retry.meta["block_retries"] == 1
    assert "proxy" not in retry.meta and retry.dont_filter

    retry2 = asyncio.run(mw.process_response(retry, blocked.replace(request=retry), spider))
    assert retry2.meta["block_retries"] == 2
    with pytest.raises(IgnoreRequest, match="blocked by portal"):
        asyncio.run(mw.process_response(retry2, blocked.replace(request=retry2), spider))
    assert spider.blocked_count == 1


def test_ok_response_passes_through():
    mw = BlockDetectionMiddleware(3, 0)
    req = Request("https://a.pk/")
    ok = HtmlResponse(req.url, status=200, body=b"<html>ok</html>", request=req)
    assert asyncio.run(mw.process_response(req, ok, _spider())) is ok


# End to end: Scrapy -> antiblock middlewares -> curl_cffi (impersonate) -> local server.

class _FlakyHandler(BaseHTTPRequestHandler):
    hits = 0
    user_agents = []

    def do_GET(self):  # noqa: N802
        type(self).hits += 1
        type(self).user_agents.append(self.headers.get("User-Agent", ""))
        if type(self).hits <= 2:
            self.send_response(403)
            self.end_headers()
            return
        body = b"<html><body><h1 id='ok'>listings</h1></body></html>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def test_end_to_end_crawl_recovers_from_403(monkeypatch):
    monkeypatch.setenv("SCRAPER_BLOCK_BACKOFF_SECONDS", "0")
    from leads.settings import get_settings
    get_settings.cache_clear()

    server = ThreadingHTTPServer(("127.0.0.1", 0), _FlakyHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/listings"
    results = []

    class Probe(scrapy.Spider):
        name = "probe"
        blocked_count = 0

        def start_requests(self):
            yield scrapy.Request(url)

        def parse(self, response):
            results.append((response.status, response.css("#ok::text").get(), response.flags))

    from leads_scraper import settings as s
    cfg = {k: getattr(s, k) for k in dir(s) if k.isupper()}
    cfg.update(ROBOTSTXT_OBEY=False, DOWNLOAD_DELAY=0, AUTOTHROTTLE_ENABLED=False, LOG_LEVEL="ERROR",
               ITEM_PIPELINES={})
    process = CrawlerProcess(cfg)
    process.crawl(Probe)
    process.start()
    server.shutdown()
    get_settings.cache_clear()

    assert results == [(200, "listings", ["impersonate"])]
    assert _FlakyHandler.hits == 3
    assert all("Chrome/" in ua for ua in _FlakyHandler.user_agents)  # browser-owned UA
