"""Unit tests: outreach rules, channels, templates, AI answer checks, matching, billing sums, job routing."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from leads import appsettings
from leads.agents import ai, billing, matching
from leads.jobs import tasks as jobs
from leads.messaging import rules, templates, wa_cloud
from leads.messaging.channel import SendError, TemplateCall, channel_for
from leads.messaging.wa_link import WaLinkChannel
from leads.settings import get_settings

pytestmark = pytest.mark.unit

PKT = timedelta(hours=5)


def pkt(hour: int, minute: int = 0) -> datetime:
    """A moment at `hour`:`minute` Karachi time, as UTC."""
    return datetime(2026, 12, 18, hour, minute, tzinfo=UTC) - PKT


# --- rules -----------------------------------------------------------------------------------

@pytest.mark.parametrize("hour, quiet", [(8, True), (9, False), (14, False), (21, False), (22, True), (2, True)])
def test_quiet_hours(hour, quiet):
    assert rules.in_quiet_hours(pkt(hour, 30) if hour == 21 else pkt(hour), True) is quiet


def test_quiet_hours_off():
    assert rules.in_quiet_hours(pkt(23), False) is False


def test_month_start_is_utc_calendar_month():
    assert rules.month_start(datetime(2026, 12, 31, 23, 0, tzinfo=UTC)) == datetime(2026, 12, 1, tzinfo=UTC)


def test_karachi_day_start():
    # 20:30 UTC on the 17th is already 01:30 on the 18th in Karachi
    start = rules.karachi_day_start(datetime(2026, 12, 17, 20, 30, tzinfo=UTC))
    assert start.astimezone(UTC) == datetime(2026, 12, 17, 19, 0, tzinfo=UTC)


@pytest.mark.parametrize("n, text", [
    (31_000_000, "3.1 Cr"), (10_000_000, "1 Cr"), (8_500_000, "85 Lac"), (150_000, "1.5 Lac"),
    (45_000, "PKR 45,000"), (999, "PKR 999"), (None, ""),
])
def test_format_pkr_matches_the_website(n, text):
    assert rules.format_pkr(n) == text


def test_group_pk():
    assert rules.group_pk(24_000_000) == "2,40,00,000"
    assert rules.group_pk(120_000) == "1,20,000"


def test_placeholders_in_order_once():
    assert rules.placeholders("Hi {{buyer_name}}, {{ listing_title }} at {{price}}. {{buyer_name}}?") == ["buyer_name", "listing_title", "price"]


def test_render_fills_and_closes_gaps():
    body = "Assalam o alaikum {{buyer_name}}! {{listing_title}} sale par hai, {{price}}."
    assert rules.render(body, {"buyer_name": "Ali", "listing_title": "10 Marla house", "price": "3.1 Cr"}) == \
        "Assalam o alaikum Ali! 10 Marla house sale par hai, 3.1 Cr."
    assert rules.render(body, {"listing_title": "Plot", "price": "85 Lac"}) == "Assalam o alaikum! Plot sale par hai, 85 Lac."


@pytest.mark.parametrize("text, stop", [
    ("STOP", True), ("stop pls", True), ("Unsubscribe", True), ("bhai mat bhejo ye sab", True),
    ("please band karo messages", True), ("Remove my number", True),
    ("Can I stop by on Sunday to see the house?", False), ("nonstop traffic there?", False),
    ("haan dilchaspi hai", False), ("", False),
])
def test_stop_words(text, stop):
    assert rules.is_stop_request(text) is stop


def test_wa_recipient():
    assert rules.wa_recipient("0300-1234567") == "923001234567"


def test_service_window():
    now = datetime(2026, 12, 18, 12, tzinfo=UTC)
    assert rules.in_service_window(now - timedelta(hours=23), now)
    assert not rules.in_service_window(now - timedelta(hours=25), now)
    assert not rules.in_service_window(None, now)


# --- admin settings ----------------------------------------------------------------------------

@pytest.mark.parametrize("key, raw, value", [
    ("whatsapp.channel", "WA_LINK", "WA_LINK"), ("whatsapp.channel", "SMS", "WA_API"), ("whatsapp.channel", None, "WA_API"),
    ("outreach.buyer_monthly_cap", 5, 5), ("outreach.buyer_monthly_cap", 0, 3), ("outreach.buyer_monthly_cap", True, 3),
    ("outreach.ai_threshold_pct", 90, 90), ("outreach.ai_threshold_pct", 10, 75),
    ("outreach.quiet_hours", False, False), ("outreach.quiet_hours", "no", True),
])
def test_settings_fall_back_like_the_web_app(key, raw, value):
    assert appsettings.parse(key, raw) == value


# --- templates and channels ----------------------------------------------------------------------

def tpl(key, language="ROMAN_UR", wa_name="x", meta="APPROVED", body="Hi {{buyer_name}}, {{listing_title}}"):
    return templates.Template(f"id-{key}", key, body, language, wa_name, meta)


def test_choose_template_for_cloud_needs_meta_approval():
    rows = [tpl("a", wa_name=None), tpl("b", meta="PENDING"), tpl("c", language="EN")]
    assert templates.choose(rows, cloud=True).key == "c"
    assert templates.choose(rows[:2], cloud=True) is None


def test_choose_template_prefers_roman_urdu():
    rows = [tpl("en", language="EN"), tpl("ur", wa_name=None, meta="PENDING")]
    assert templates.choose(rows, cloud=False).key == "ur"


def test_call_for_named_params_in_body_order():
    call = templates.call_for(tpl("t", body="{{listing_title}} for {{buyer_name}}"), {"buyer_name": "Ali", "listing_title": "Plot"})
    assert call == TemplateCall("x", "ur", [("listing_title", "Plot"), ("buyer_name", "Ali")])


def test_cloud_payload_template_and_text():
    p = wa_cloud.payload("03001234567", "ignored", TemplateCall("buyer_first_touch_ur", "ur", [("buyer_name", "")]))
    assert p["to"] == "923001234567" and p["type"] == "template"
    assert p["template"]["components"][0]["parameters"] == [{"type": "text", "parameter_name": "buyer_name", "text": "-"}]
    t = wa_cloud.payload("03001234567", "Hello", None)
    assert t["type"] == "text" and t["text"]["body"] == "Hello"


class FakeHttp:
    def __init__(self, status, body):
        self.status, self.body, self.sent = status, body, []

    def post(self, url, headers, json, timeout):
        self.sent.append(json)
        return SimpleNamespace(status_code=self.status, text=str(self.body), json=lambda: self.body)


def test_cloud_send_ok():
    http = FakeHttp(200, {"messages": [{"id": "wamid.1"}]})
    res = wa_cloud.WaCloudChannel("t", "123", session=http).send("03001234567", "Hi", None)
    assert res.status == "SENT" and res.wa_message_id == "wamid.1"


@pytest.mark.parametrize("status, body, fatal", [(401, {"error": "bad token"}, True), (500, {}, False), (200, {}, False)])
def test_cloud_send_errors(status, body, fatal):
    with pytest.raises(SendError) as e:
        wa_cloud.WaCloudChannel("t", "123", session=FakeHttp(status, body)).send("03001234567", "Hi", None)
    assert e.value.fatal is fatal


def test_channel_for_falls_back_to_the_send_queue_without_keys():
    s = SimpleNamespace(whatsapp_token=None, whatsapp_phone_number_id=None, whatsapp_api_version="v20.0")
    assert isinstance(channel_for("WA_API", s), WaLinkChannel)
    assert isinstance(channel_for("WA_LINK", s), WaLinkChannel)
    s.whatsapp_token, s.whatsapp_phone_number_id = "t", "1"
    assert channel_for("WA_API", s).automatic is True


def test_link_channel_waits_for_a_person():
    assert WaLinkChannel().send("03001234567", "Hi", None).status == "PENDING_STAFF"


# --- AI answers are checked before use ---------------------------------------------------------

def fake(answer):
    calls = []

    def generate(system, prompt, schema, temperature):
        calls.append(prompt)
        return answer
    generate.calls = calls
    return generate


def test_parse_reading():
    r = ai.parse_reading({"intent": "INTERESTED", "confidence": 1.4,
                          "extracted": {"budget_min_pkr": 40_000_000, "budget_max_pkr": 30_000_000, "timeline": " 2 months ", "area": ""}})
    assert r == ai.Reading("INTERESTED", 1.0, 30_000_000, 40_000_000, "2 months", None)


@pytest.mark.parametrize("out", [None, {}, {"intent": "MAYBE", "confidence": 0.9}, {"intent": "STOP", "confidence": "high"},
                                 {"intent": "STOP", "confidence": True}])
def test_parse_reading_rejects_bad_answers(out):
    assert ai.parse_reading(out) is None


def test_classify_reply_uses_the_model():
    g = fake({"intent": "QUESTION", "confidence": 0.8})
    assert ai.classify_reply(g, "corner hai?", "10 Marla house for sale", "10 Marla house").intent == "QUESTION"
    assert "corner hai?" in g.calls[0]
    assert ai.classify_reply(None, "x", None, None) is None


@pytest.mark.parametrize("text, ok", [("Salam Ali, ghar 3.1 Cr ka hai.", True), ("", False), ("Hi {{buyer_name}}", False),
                                      ("x" * 800, False), (42, False)])
def test_clean_message(text, ok):
    assert (ai.clean_message(text) is not None) is ok


def test_write_first_touch_falls_back():
    assert ai.write_first_touch(fake({"message": "Salam Ali!"}), "base", {}, "Ali") == "Salam Ali!"
    assert ai.write_first_touch(fake({"message": "{{price}}"}), "base", {}, "Ali") is None
    assert ai.write_first_touch(fake(None), "base", {}, None, to="seller") is None
    assert ai.write_first_touch(None, "base", {}, "Ali") is None


def test_answer_question_only_when_the_facts_answer_it():
    assert ai.answer_question(fake({"can_answer": True, "message": "Ji, 5 bedrooms hain."}), "kitne kamre?", [("OUT", "x")], {}) == "Ji, 5 bedrooms hain."
    assert ai.answer_question(fake({"can_answer": False, "message": "Pata nahi"}), "school qareeb?", [], {}) is None


# --- matching ------------------------------------------------------------------------------------

NOW = datetime(2026, 12, 18, tzinfo=UTC)
HOUSE = matching.Subject("HOUSE", "house", 30_000_000, 33.6844, 73.0479)


def cand(cid, price=30_000_000, same=False, lat=None, lng=None, cat="house", days=10, prop=None, mid=None):
    return matching.Candidate(cid, mid or f"ml-{cid}", cat, price, same, lat, lng, NOW - timedelta(days=days), prop)


def test_portal_category_and_groups():
    assert matching.Subject("HOUSE", "upper-portion", 1).portal_category == "portion"
    assert matching.Subject("FLAT", "house", 1).portal_category == "flat"  # a type of another form type is ignored
    assert matching.Subject("COMMERCIAL", "gym", 1).portal_category == "commercial_other"
    p = matching.MatchParams()
    assert "portion" in matching.categories_for(HOUSE, p)
    assert matching.categories_for(HOUSE, matching.MatchParams(same_type=True)) == ["house"]


def test_price_band():
    assert matching.price_band(30_000_000, 25) == (22_500_000, 37_500_000)


def test_score_prefers_same_area_close_price_same_type():
    p = matching.MatchParams()
    best = matching.score(HOUSE, cand("a", same=True), p, NOW)
    worse_price = matching.score(HOUSE, cand("b", price=36_000_000, same=True), p, NOW)
    other_type = matching.score(HOUSE, cand("c", same=True, cat="portion"), p, NOW)
    city_only = matching.score(HOUSE, cand("d"), p, NOW)
    assert best > worse_price and best > other_type and best > city_only
    assert 0 < city_only <= 1


def test_score_drops_people_beyond_the_radius():
    p = matching.MatchParams(radius_km=5)
    assert matching.score(HOUSE, cand("near", lat=33.69, lng=73.05), p, NOW) is not None
    assert matching.score(HOUSE, cand("far", lat=33.60, lng=73.20), p, NOW) is None


def test_rank_one_row_per_person_best_ad_first():
    p = matching.MatchParams()
    ranked = matching.rank(HOUSE, [cand("a", price=37_000_000, mid="x"), cand("a", same=True, mid="y"), cand("b")], p, NOW, 5)
    assert [r[0] for r in ranked] == ["a", "b"] and ranked[0][1] == "y"
    assert len(matching.rank(HOUSE, [cand("a"), cand("b"), cand("c")], p, NOW, 2)) == 2


def test_to_plan():
    p = matching.MatchParams(max_targets=200, targets_per_lead=20)
    assert matching.to_plan(10, 0, 0, p) == 200
    assert matching.to_plan(10, 8, 15, p) == 25
    assert matching.to_plan(10, 10, 0, p) == 0
    assert matching.to_plan(5, 0, 300, p) == 0


def test_match_params_from_json():
    assert matching.MatchParams.from_json({"price_window_pct": 40, "radius_km": 3, "same_type": True}) == \
        matching.MatchParams(price_window_pct=40, radius_km=3.0, same_type=True)
    assert matching.MatchParams.from_json({"price_window_pct": 900, "radius_km": "far"}) == matching.MatchParams()
    assert matching.MatchParams.from_json(None) == matching.MatchParams()


# --- billing sums ------------------------------------------------------------------------------

def test_cashback_for_missed_leads():
    assert billing.undelivered(10, 7) == 3
    assert billing.cashback_pkr(10, 7, 1500) == 4500
    assert billing.cashback_pkr(10, 12, 1500) == 0


def test_days_left_rounds_up():
    assert billing.days_left(NOW + timedelta(days=2, hours=1), NOW) == 3
    assert billing.days_left(NOW + timedelta(minutes=5), NOW) == 1


# --- job routing -----------------------------------------------------------------------------------

def test_every_routed_job_has_a_handler_and_a_known_queue():
    assert set(jobs.QUEUES) == set(jobs.handlers())
    assert set(jobs.QUEUES.values()) <= {"agents", "messaging"}
    assert "CRAWL_MANUAL" in jobs.HANDLED


# --- default templates (scripts/seed_config.py) ------------------------------------------------

BUYER_VALUES = {"buyer_name", "listing_title", "price", "area", "city", "size", "link"}
KNOWN_VALUES = {"BUYER_CAMPAIGN": BUYER_VALUES, "FOLLOW_UP": BUYER_VALUES,
                "PROSPECT_SELLER": {"seller_name", "buyer_name", "listing_title", "price", "area", "city"}}


def test_default_templates_can_be_filled():
    from leads.messaging.rules import placeholders, render
    from scripts.seed_config import TEMPLATES

    assert {(p, lang) for _, p, lang, _ in TEMPLATES} == {(p, lang) for p in KNOWN_VALUES for lang in ("ROMAN_UR", "EN")}
    for key, purpose, _, body in TEMPLATES:
        assert set(placeholders(body)) <= KNOWN_VALUES[purpose], key
        assert len(body) <= 1024 and "STOP" in body, key
        bare = render(body, {})  # no name and no site address: still reads as a sentence
        assert "{{" not in bare and " !" not in bare and "\n\n" not in bare, key


def test_which_cloud_api_refusals_are_tried_again():
    import requests

    from leads.messaging.channel import SendError
    from leads.messaging.wa_cloud import WaCloudChannel

    def outcome(result):
        def post(*a, **k):
            if isinstance(result, Exception):
                raise result
            return type("R", (), {"status_code": result, "text": "no", "json": lambda self: {}})()
        ch = WaCloudChannel("t", "1", session=type("S", (), {"post": staticmethod(post)})())
        try:
            ch.send("03001234567", "hi", None)
        except SendError as e:
            return e.fatal, e.retry

    assert outcome(401) == (True, False)
    assert outcome(400) == (False, False)
    assert outcome(429) == (False, True) and outcome(503) == (False, True)
    assert outcome(requests.ConnectionError()) == (False, True)
    assert outcome(requests.ReadTimeout()) == (False, False)  # it may have gone out



@pytest.mark.parametrize(("base", "database", "link"), [
    ("https://leads.example/", "postgresql://u:p@db.example:5432/x", "https://leads.example/property/a"),
    ("http://leads.localhost:3000", "postgresql://u:p@localhost:5432/x", "http://leads.localhost:3000/property/a"),
    # a laptop's worker on the live database: nobody else could open that link
    ("http://leads.localhost:3000", "postgresql://u:p@db.example:5432/x", None),
    (None, "postgresql://u:p@localhost:5432/x", None),
])
def test_links_in_messages_open_for_the_person_who_gets_them(base, database, link):
    s = get_settings().model_copy(update={"buyer_site_url": base, "database_url": database})
    assert templates.listing_link(s, "a") == link
