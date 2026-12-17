"""Unit tests: embedded-JSON extraction, block detection and downloader middlewares."""

import asyncio
from types import SimpleNamespace

import pytest
from scrapy.exceptions import IgnoreRequest
from scrapy.http import HtmlResponse, Request

from leads_scraper import antiblock, extract
from leads_scraper.middlewares import ZAMEEN_BASE_COOKIES, PlatformCookieMiddleware

pytestmark = pytest.mark.unit


# --- extract -------------------------------------------------------------------------

def test_window_state_parses_object():
    html = '<script>window.state = {"a": {"b": [1, 2]}};var x=1;</script>'
    assert extract.window_state(html) == {"a": {"b": [1, 2]}}


def test_window_state_without_spaces():
    assert extract.window_state("<script>window.state={\"k\":1}</script>") == {"k": 1}


def test_window_state_missing_raises():
    with pytest.raises(ValueError, match="window.state"):
        extract.window_state("<html></html>")


def test_next_data_parses_script():
    html = '<script id="__NEXT_DATA__" type="application/json">{"props": {"x": 1}}</script>'
    assert extract.next_data(html) == {"props": {"x": 1}}


def test_next_data_multiline():
    html = '<script id="__NEXT_DATA__">\n{"a":\n 2}\n</script>'
    assert extract.next_data(html) == {"a": 2}


def test_next_data_missing_raises():
    with pytest.raises(ValueError, match="__NEXT_DATA__"):
        extract.next_data("<script>{}</script>")


SEARCH_HITS_CASES = [
    ({"algolia": {"content": {"hits": [{"x": 1}]}}}, [{"x": 1}]),
    ({"algolia": {"content": {"hits": "oops"}}}, []),
    ({"algolia": None}, []),
    ({}, []),
]


def test_search_hits():
    for state, expected in SEARCH_HITS_CASES:
        assert extract.search_hits(state) == expected


def test_hit_dates_prefers_created_at():
    state = {"algolia": {"content": {"hits": [{"externalID": 1, "createdAt": 5, "timestamp": 9}]}}}
    assert extract.hit_dates(state) == {"1": 5}


def test_hit_dates_skips_non_dict_hits():
    state = {"algolia": {"content": {"hits": ["junk", None, {"externalID": "2", "timestamp": 3}]}}}
    assert extract.hit_dates(state) == {"2": 3}


# --- is_blocked -------------------------------------------------------------------------

BLOCK_STATUSES_CASES = [403, 429, 503]


def test_block_statuses():
    for status in BLOCK_STATUSES_CASES:
        assert antiblock.is_blocked(status, b"") == f"HTTP {status}"


SMALL_CHALLENGE_PAGE_IS_BLOCKED_CASES = [
    b"<title>Just a moment...</title>",
    b"<div class='cf-chl-widget'>",
    b"<div id='px-captcha'></div>",
    b"<script src='https://captcha-delivery.com/c.js'>",
    b"<div class='g-recaptcha'>",
    b"<title>Access Denied</title>",
]


def test_small_challenge_page_is_blocked():
    for body in SMALL_CHALLENGE_PAGE_IS_BLOCKED_CASES:
        assert antiblock.is_blocked(200, body) == "challenge page"


def test_large_page_mentioning_captcha_is_not_blocked():
    body = b"x" * 70_000 + b"g-recaptcha"
    assert antiblock.is_blocked(200, body) is None


NORMAL_PAGES_NOT_BLOCKED_CASES = [200, 301, 404, 500]


def test_normal_pages_not_blocked():
    for status in NORMAL_PAGES_NOT_BLOCKED_CASES:
        assert antiblock.is_blocked(status, b"<html>listing</html>") is None


# --- ImpersonateMiddleware ------------------------------------------------------------------

def test_impersonate_sets_meta_and_drops_browser_headers():
    req = Request("https://x", headers={"User-Agent": "py", "Accept-Encoding": "gzip", "X-Keep": "1"})
    antiblock.ImpersonateMiddleware("chrome").process_request(req)
    assert req.meta["impersonate"] == "chrome"
    assert b"User-Agent" not in req.headers and b"Accept-Encoding" not in req.headers
    assert req.headers.get("X-Keep") == b"1"


def test_impersonate_disabled_when_empty():
    req = Request("https://x", headers={"User-Agent": "py"})
    antiblock.ImpersonateMiddleware("").process_request(req)
    assert "impersonate" not in req.meta and req.headers.get("User-Agent") == b"py"


def test_impersonate_opt_out_per_request():
    req = Request("https://x", meta={"impersonate": False}, headers={"User-Agent": "py"})
    antiblock.ImpersonateMiddleware("chrome").process_request(req)
    assert req.meta["impersonate"] is False and req.headers.get("User-Agent") == b"py"


def test_impersonate_keeps_request_specific_browser():
    req = Request("https://x", meta={"impersonate": "safari"})
    antiblock.ImpersonateMiddleware("chrome").process_request(req)
    assert req.meta["impersonate"] == "safari"


# --- ProxyPoolMiddleware -----------------------------------------------------------------------

def test_proxy_pool_round_robin():
    mw = antiblock.ProxyPoolMiddleware(["http://a", "http://b"])
    assert [mw.next_proxy() for _ in range(3)] == ["http://a", "http://b", "http://a"]


def test_proxy_pool_assigns_proxy_to_request():
    req = Request("https://x")
    antiblock.ProxyPoolMiddleware(["http://a"]).process_request(req)
    assert req.meta["proxy"] == "http://a"


def test_proxy_pool_respects_existing_proxy():
    req = Request("https://x", meta={"proxy": "http://mine"})
    antiblock.ProxyPoolMiddleware(["http://a"]).process_request(req)
    assert req.meta["proxy"] == "http://mine"


def test_empty_proxy_pool_is_direct():
    mw = antiblock.ProxyPoolMiddleware([])
    req = Request("https://x")
    mw.process_request(req)
    assert mw.next_proxy() is None and "proxy" not in req.meta


# --- BlockDetectionMiddleware -------------------------------------------------------------------

class _Stats:
    def __init__(self):
        self.values = {}

    def inc_value(self, key):
        self.values[key] = self.values.get(key, 0) + 1


def _spider():
    import logging
    return SimpleNamespace(name="olx", crawler=SimpleNamespace(stats=_Stats()), blocked_count=0,
                           logger=logging.getLogger("t"))


def _resp(status, body=b"<html>ok</html>", meta=None):
    req = Request("https://www.olx.com.pk/x", meta=meta or {})
    return req, HtmlResponse(req.url, status=status, body=body, request=req)


def _run(coro):
    return asyncio.run(coro)


def test_block_middleware_passes_good_response():
    req, resp = _resp(200)
    assert _run(antiblock.BlockDetectionMiddleware(3, 0).process_response(req, resp, _spider())) is resp


def test_block_middleware_retries_with_backoff_meta():
    req, resp = _resp(403, meta={"proxy": "http://a", "download_slot": "s"})
    spider = _spider()
    out = _run(antiblock.BlockDetectionMiddleware(3, 0).process_response(req, resp, spider))
    assert isinstance(out, Request) and out.dont_filter
    assert out.meta["block_retries"] == 1 and "proxy" not in out.meta and "download_slot" not in out.meta
    assert spider.crawler.stats.values["antiblock/olx/blocked"] == 1


def test_block_middleware_gives_up_after_max_retries():
    req, resp = _resp(429, meta={"block_retries": 2})
    spider = _spider()
    with pytest.raises(IgnoreRequest):
        _run(antiblock.BlockDetectionMiddleware(2, 0).process_response(req, resp, spider))
    assert spider.blocked_count == 1 and spider.crawler.stats.values["antiblock/olx/gave_up"] == 1


def test_block_middleware_allows_expected_block_status():
    req, resp = _resp(429, meta={"allow_block_status": True})
    assert _run(antiblock.BlockDetectionMiddleware(3, 0).process_response(req, resp, _spider())) is resp


# --- PlatformCookieMiddleware ---------------------------------------------------------------------

def test_zameen_cookies_with_city():
    req = Request("https://www.zameen.com/Homes/x.html", meta={"zameen_city": {"id": 3, "name": "Islamabad"}})
    PlatformCookieMiddleware().process_request(req)
    assert req.cookies["userCity"] == "3" and '"cityName":"Islamabad"' in req.cookies["userLocation"]
    for k, v in ZAMEEN_BASE_COOKIES.items():
        assert req.cookies[k] == v


def test_zameen_cookies_without_city():
    req = Request("https://www.zameen.com/Homes/x.html")
    PlatformCookieMiddleware().process_request(req)
    assert "userCity" not in req.cookies and req.cookies["is_elastic_enabled"] == "true"


def test_other_portals_get_no_zameen_cookies():
    req = Request("https://www.olx.com.pk/x")
    PlatformCookieMiddleware().process_request(req)
    assert not req.cookies
