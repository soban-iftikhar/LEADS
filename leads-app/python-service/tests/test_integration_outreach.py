"""Integration: the outreach loop on the test database, with a fake AI and the wa.me channel.

campaign start -> people picked -> messages wait in the send queue -> a person sends them ->
replies are read -> leads delivered, do-not-contact honoured -> the package ends.
"""

import hashlib
import re
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from psycopg.types.json import Jsonb

from leads.agents import billing, campaign, classifier, prospect, replies
from leads.crypto import encrypt_phone, hash_phone
from leads.jobs import tasks as jobs
from leads.messaging import sender
from leads.messaging.channel import SendError, SendResult
from leads.messaging.wa_link import WaLinkChannel
from leads.settings import get_settings
from tests.conftest import TEST_ENC_KEY, TEST_PEPPER
from tests.db_seed import add_listing, add_region, drop_region, scalar

pytestmark = pytest.mark.integration

NOW = datetime(2026, 12, 18, 7, 0, tzinfo=UTC)  # 12 noon in Karachi
LINK = WaLinkChannel()
SETTINGS = {"outreach.ai_threshold_pct": 75, "outreach.buyer_monthly_cap": 3, "outreach.quiet_hours": True}


def no_ai(system, prompt, schema, temperature):
    return None


def ai_says(answer):
    return lambda system, prompt, schema, temperature: answer


def add_contact(conn, phone: str, name: str, dnc: bool = False) -> str:
    return conn.execute(
        """INSERT INTO app.contacts (phone_hash, phone_enc, name, first_source, dnc) VALUES (%s, %s, %s, 'PORTAL_SELLER', %s)
           RETURNING id::text""", (hash_phone(phone, TEST_PEPPER), encrypt_phone(phone, TEST_ENC_KEY), name, dnc)).fetchone()[0]


@pytest.fixture
def world(db):
    """A customer's live 10 Marla house, a paid 2-lead package, templates, and portal sellers around it."""
    rid, city, areas = add_region(db, areas=[("Itest Sector", (), 33.68, 73.04), ("Itest Far", (), 33.70, 73.10)])
    sector, far = areas["Itest Sector"], areas["Itest Far"]
    tag = uuid.uuid4().hex[:8]
    with db.connection() as conn, conn.transaction():
        saved = dict(conn.execute("SELECT key, value FROM config.app_settings WHERE key = ANY(%s)", (list(SETTINGS),)).fetchall())
        for k, v in SETTINGS.items():
            conn.execute("""INSERT INTO config.app_settings (key, value) VALUES (%s, to_jsonb(%s::text::json))
                            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value""", (k, str(v).lower() if isinstance(v, bool) else str(v)))
        owner_phone = "03001110000"
        user = conn.execute(
            """INSERT INTO app.users (email, password_hash, full_name, kind, phone_hash) VALUES (%s, 'x', 'Itest Owner', 'OWNER', %s)
               RETURNING id::text""", (f"itest-{tag}@example.com", hash_phone(owner_phone, TEST_PEPPER))).fetchone()[0]
        listing = conn.execute(
            """INSERT INTO app.listings (customer_id, source, slug, title, category, sub_type, price_pkr, size_value, size_unit,
                                         size_sqft, region_id, locality_id, lat, lng, status, published_at)
               VALUES (%s, 'SELF_POSTED', %s, '10 Marla house', 'HOUSE', 'house', 30000000, 10, 'MARLA', 2250, %s, %s,
                       33.68, 73.04, 'APPROVED', %s) RETURNING id::text""", (user, f"itest-{tag}", rid, sector, NOW)).fetchone()[0]
        plan = conn.execute("INSERT INTO config.package_plans (name, lead_count, price_pkr) VALUES ('Itest plan', 2, 3000) RETURNING id::text").fetchone()[0]
        order = conn.execute(
            """INSERT INTO app.orders (customer_id, listing_id, package_plan_id, lead_count, price_pkr, price_per_lead_pkr, status,
                                       window_starts_at, window_ends_at)
               VALUES (%s, %s, %s, 2, 3000, 1500, 'ACTIVE', %s, %s) RETURNING id::text""",
            (user, listing, plan, NOW - timedelta(days=1), NOW + timedelta(days=59))).fetchone()[0]
        tpl_ids = [conn.execute(
            """INSERT INTO config.message_templates (key, purpose, language, body, wa_template_name, meta_status)
               VALUES (%s, %s, 'ROMAN_UR', %s, %s, 'APPROVED') RETURNING id::text""", row).fetchone()[0] for row in (
            (f"aaa_itest_buyer_{tag}", "BUYER_CAMPAIGN", "Salam {{buyer_name}}! {{listing_title}}, {{area}} mein {{price}}. Dilchaspi hai?", "itest_b"),
            (f"aaa_itest_follow_{tag}", "FOLLOW_UP", "{{buyer_name}}, {{listing_title}} abhi available hai.", "itest_f"),
            (f"aaa_itest_seller_{tag}", "PROSPECT_SELLER", "Salam! Aap ki {{listing_title}} ke liye buyers dhoond sakte hain.", "itest_s"),
        )]
        people = {
            "ali": add_contact(conn, "03001110001", "Ali"),
            "sara": add_contact(conn, "03001110002", "Sara"),
            "omar": add_contact(conn, "03001110003", "Omar"),
            "far": add_contact(conn, "03001110004", "Far Away"),
            "dnc": add_contact(conn, "03001110005", "No Thanks", dnc=True),
            "owner": add_contact(conn, owner_phone, "Owner Himself"),
        }
    ads = {
        "ali": add_listing(db, city=city, region_id=rid, locality_id=sector, price=30_500_000, lat=33.681, lng=73.041),
        "sara": add_listing(db, city=city, region_id=rid, locality_id=sector, price=27_000_000, category="portion"),
        "omar": add_listing(db, city=city, region_id=rid, locality_id=None, locality="Somewhere", price=33_000_000),
        "far": add_listing(db, city=city, region_id=rid, locality_id=far, price=30_000_000, lat=33.70, lng=73.30),
        "dnc": add_listing(db, city=city, region_id=rid, locality_id=sector, price=30_000_000),
        "owner": add_listing(db, city=city, region_id=rid, locality_id=sector, price=30_000_000),
    }
    with db.connection() as conn, conn.transaction():
        for who, ad in ads.items():
            conn.execute("INSERT INTO intel.seller_contact_links (contact_id, master_listing_id) VALUES (%s, %s)", (people[who], ad))
    yield SimpleNamespace(pool=db, user=user, listing=listing, order=order, plan=plan, people=people, ads=ads, region=rid)
    with db.connection() as conn, conn.transaction():
        # as the db fixture does before every test: contacts and, through them, ads, listings, orders, leads, messages
        conn.execute("TRUNCATE app.contacts, master.listings CASCADE")
        conn.execute("DELETE FROM config.package_plans WHERE id = %s", (plan,))
        conn.execute("DELETE FROM config.message_templates WHERE id = ANY(%s::uuid[])", (tpl_ids,))
        conn.execute("DELETE FROM app.users WHERE id = %s", (user,))
        for k in SETTINGS:
            if k in saved:
                conn.execute("UPDATE config.app_settings SET value = %s WHERE key = %s", (Jsonb(saved[k]), k))
            else:
                conn.execute("DELETE FROM config.app_settings WHERE key = %s", (k,))
    drop_region(db, rid)


def one(pool, query, params=()):
    with pool.connection() as conn:
        return conn.execute(query, params).fetchone()


def every(pool, query, params=()):
    with pool.connection() as conn:
        return conn.execute(query, params).fetchall()


def target_of(w, who):
    return scalar(w.pool, "SELECT t.id::text FROM app.campaign_targets t JOIN app.campaigns c ON c.id = t.campaign_id "
                          "WHERE c.order_id = %s AND t.contact_id = %s", (w.order, w.people[who]))


def send_by_hand(w, who):
    """What the send queue's "Mark sent" does."""
    with w.pool.connection() as conn, conn.transaction():
        msg, target = conn.execute(
            """SELECT m.id::text, m.campaign_target_id::text FROM app.messages m WHERE m.contact_id = %s AND m.direction = 'OUT'
               AND m.status = 'PENDING_STAFF'""", (w.people[who],)).fetchone()
        sender.mark_sent(conn, msg, None, target, None, NOW)


def reply(w, who, body, at=NOW + timedelta(hours=1)) -> str:
    """A reply as the webhook stores it: not linked to anything yet."""
    with w.pool.connection() as conn:
        return conn.execute(
            """INSERT INTO app.messages (contact_id, direction, channel, body, status, created_at)
               VALUES (%s, 'IN', 'WA_LINK', %s, 'RECEIVED', %s) RETURNING id::text""", (w.people[who], body, at)).fetchone()[0]


def test_campaign_start_picks_nearby_sellers_and_queues_for_the_send_queue(world):
    w = world
    out = campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    assert out["planned"] == 3 and out["queued"] == 3
    picked = {r[0] for r in every(
        w.pool, "SELECT contact_id::text FROM app.campaign_targets t JOIN app.campaigns c ON c.id = t.campaign_id WHERE c.order_id = %s",
        (w.order,))}
    # not the do-not-contact seller, not the owner, not someone 20 km away
    assert picked == {w.people["ali"], w.people["sara"], w.people["omar"]}
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "RUNNING"
    body = scalar(w.pool, "SELECT body FROM app.messages WHERE contact_id = %s AND direction = 'OUT'", (w.people["ali"],))
    assert body.startswith("Salam Ali! 10 Marla house, Itest Sector mein 3 Cr")
    assert scalar(w.pool, "SELECT count(*) FROM app.messages WHERE status = 'PENDING_STAFF' AND channel = 'WA_LINK'") == 3
    assert scalar(w.pool, "SELECT listings_sent FROM app.contact_cap_counters WHERE contact_id = %s", (w.people["ali"],)) == 1
    # a second round picks nobody new and sends nothing twice
    again = campaign.run(w.pool, scalar(w.pool, "SELECT id::text FROM app.campaigns WHERE order_id = %s", (w.order,)), NOW,
                         no_ai, LINK)
    assert again["planned"] == 0 and again["queued"] == 0


def test_interested_reply_becomes_a_lead(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    send_by_hand(w, "ali")
    assert scalar(w.pool, "SELECT status::text FROM app.campaign_targets WHERE id = %s", (target_of(w, "ali"),)) == "SENT"
    msg = reply(w, "ali", "Haan bilkul, budget 3 crore hai, kab dekh sakta hoon?")
    out = classifier.classify(w.pool, {"messageId": msg}, NOW, generate=ai_says(
        {"intent": "INTERESTED", "confidence": 0.93, "extracted": {"budget_max_pkr": 30_000_000, "timeline": "this month"}}))
    assert out["outcome"] == "delivered"
    lead = one(w.pool, "SELECT customer_id::text, order_id::text, counts_toward_order, budget_max_pkr, buyer_name "
                       "FROM app.leads WHERE id = %s", (out["lead"],))
    assert lead == (w.user, w.order, True, 30_000_000, "Ali")
    assert scalar(w.pool, "SELECT delivered_count FROM app.orders WHERE id = %s", (w.order,)) == 1
    assert scalar(w.pool, "SELECT campaign_target_id::text FROM app.messages WHERE id = %s", (msg,)) == target_of(w, "ali")
    assert scalar(w.pool, "SELECT status::text FROM app.campaign_targets WHERE id = %s", (target_of(w, "ali"),)) == "CONVERTED"
    assert scalar(w.pool, "SELECT payload->>'said' FROM ops.notifications WHERE user_id = %s AND type = 'LEAD_DELIVERED'",
                  (w.user,)).startswith("Haan bilkul")
    # the same reply read again (a retried job) changes nothing
    assert classifier.classify(w.pool, {"messageId": msg}, NOW, generate=no_ai) == {"skipped": "already read"}


def test_stop_needs_no_ai_and_takes_back_unsent_messages(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    # Sara answers an old wa.me message before hers was even sent: hers is taken back
    msg = reply(w, "sara", "STOP")
    out = classifier.classify(w.pool, {"messageId": msg}, NOW, generate=no_ai)
    assert out["dnc"] is True
    assert scalar(w.pool, "SELECT dnc_reason::text FROM app.contacts WHERE id = %s", (w.people["sara"],)) == "STOP_REQUEST"
    assert scalar(w.pool, "SELECT count(*) FROM app.messages WHERE contact_id = %s AND direction = 'OUT'", (w.people["sara"],)) == 0
    assert scalar(w.pool, "SELECT listings_sent FROM app.contact_cap_counters WHERE contact_id = %s", (w.people["sara"],)) == 0
    assert scalar(w.pool, "SELECT status::text FROM app.campaign_targets WHERE id = %s", (target_of(w, "sara"),)) == "STOPPED"
    assert scalar(w.pool, "SELECT classifier_model FROM app.messages WHERE id = %s", (msg,)) == "keywords"


def test_unsure_reply_waits_for_a_person_and_questions_get_answers(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    send_by_hand(w, "omar")
    unsure = reply(w, "omar", "hmm dekhte hain")
    classifier.classify(w.pool, {"messageId": unsure}, NOW, generate=ai_says({"intent": "INTERESTED", "confidence": 0.5}))
    assert scalar(w.pool, "SELECT needs_review FROM app.messages WHERE id = %s", (unsure,)) is True
    assert scalar(w.pool, "SELECT count(*) FROM app.leads WHERE contact_id = %s", (w.people["omar"],)) == 0

    question = reply(w, "omar", "Corner hai? Kitne kamre hain?", NOW + timedelta(hours=2))
    out = classifier.classify(w.pool, {"messageId": question}, NOW, generate=ai_says({"intent": "QUESTION", "confidence": 0.9}))
    assert out["answer"] == "queued"
    job = one(w.pool, "SELECT type::text, payload FROM ops.job_requests WHERE dedupe_key = %s", (f"answer:{question}",))
    assert job[0] == "SEND_MESSAGE" and job[1]["kind"] == "ai_answer"
    sent = replies.send(w.pool, job[1], NOW + timedelta(hours=2), generate=ai_says({"can_answer": True, "message": "Ji, 10 Marla hai."}),
                        channel=LINK)
    assert sent["outcome"] == "queued"
    assert scalar(w.pool, "SELECT body FROM app.messages WHERE id = %s", (sent["message"],)) == "Ji, 10 Marla hai."
    # an answer is not a new property: the cap stays at one
    assert scalar(w.pool, "SELECT listings_sent FROM app.contact_cap_counters WHERE contact_id = %s", (w.people["omar"],)) == 1


def test_last_lead_completes_the_package_and_stops_the_campaign(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    for who in ("ali", "omar"):
        send_by_hand(w, who)
        classifier.classify(w.pool, {"messageId": reply(w, who, "Interested hoon")}, NOW,
                            generate=ai_says({"intent": "INTERESTED", "confidence": 0.95}))
    assert scalar(w.pool, "SELECT status::text FROM app.orders WHERE id = %s", (w.order,)) == "COMPLETED"
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "DONE"
    # Sara's message was never sent: it is taken back and her cap slot returned
    assert scalar(w.pool, "SELECT count(*) FROM app.messages WHERE contact_id = %s", (w.people["sara"],)) == 0
    assert scalar(w.pool, "SELECT payload->>'deliveredCount' FROM ops.notifications WHERE user_id = %s AND type = 'ORDER_ENDED'",
                  (w.user,)) == "2"
    assert scalar(w.pool, "SELECT count(*) FROM app.cashbacks WHERE order_id = %s", (w.order,)) == 0


def test_closed_window_pays_back_missed_leads(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    send_by_hand(w, "ali")
    classifier.classify(w.pool, {"messageId": reply(w, "ali", "yes")}, NOW, generate=ai_says({"intent": "INTERESTED", "confidence": 0.9}))
    later = NOW + timedelta(days=60)
    with w.pool.connection() as conn, conn.transaction():
        assert billing.close_expired(conn, later) == {"COMPLETED": 0, "EXPIRED": 1}
    row = one(w.pool, "SELECT undelivered_count, amount_pkr, status::text FROM app.cashbacks WHERE order_id = %s", (w.order,))
    assert row == (1, 1500, "PENDING")
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "DONE"


def test_ending_notice_once(world):
    w = world
    soon = NOW + timedelta(days=57)
    with w.pool.connection() as conn, conn.transaction():
        assert billing.warn_ending(conn, soon) == 1
        assert billing.warn_ending(conn, soon) == 0
    assert scalar(w.pool, "SELECT payload->>'daysLeft' FROM ops.notifications WHERE user_id = %s AND type = 'ORDER_ENDING'", (w.user,)) == "2"


def test_seller_invite(world):
    w = world
    with w.pool.connection() as conn:
        pid = conn.execute(
            """INSERT INTO app.prospect_outreach (master_listing_id, contact_id, selected_by_id) VALUES (%s, %s, %s)
               RETURNING id::text""", (w.ads["far"], w.people["far"], w.user)).fetchone()[0]
    out = prospect.start(w.pool, {"prospectOutreachId": pid}, NOW, generate=ai_says({"message": "Salam! Buyers mil sakte hain."}), channel=LINK)
    assert out["outcome"] == "queued"
    assert scalar(w.pool, "SELECT body FROM app.messages WHERE id = %s", (out["message"],)) == "Salam! Buyers mil sakte hain."
    with w.pool.connection() as conn, conn.transaction():
        sender.mark_sent(conn, out["message"], None, None, pid, NOW)
    assert scalar(w.pool, "SELECT status::text FROM app.prospect_outreach WHERE id = %s", (pid,)) == "CONTACTED"
    # a second invite job does nothing
    assert "skipped" in prospect.start(w.pool, {"prospectOutreachId": pid}, NOW, generate=no_ai, channel=LINK)


def test_job_for_an_unpaid_order_fails_without_retrying(world):
    w = world
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.orders SET status = 'PENDING_PAYMENT' WHERE id = %s", (w.order,))
        job = conn.execute(
            """INSERT INTO ops.job_requests (type, payload, status, attempts, locked_at) VALUES ('CAMPAIGN_START', %s, 'RUNNING', 1, now())
               RETURNING id::text""", (Jsonb({"orderId": w.order}),)).fetchone()[0]
    assert jobs.run_job(job, 2) == "stale"  # an older delivery of the task does nothing
    assert jobs.run_job(job, 1).startswith("skipped")
    row = one(w.pool, "SELECT status::text, error FROM ops.job_requests WHERE id = %s", (job,))
    assert row[0] == "FAILED" and "pending payment" in row[1]


def test_dispatcher_routes_agent_jobs_and_reclaims_lost_ones(db, monkeypatch):
    sent = []
    monkeypatch.setattr(jobs.run_job, "apply_async", lambda args, queue: sent.append((args, queue)))
    with db.connection() as conn:
        classify = conn.execute("INSERT INTO ops.job_requests (type, payload) VALUES ('CLASSIFY_MESSAGE', '{}') RETURNING id::text").fetchone()[0]
        answer = conn.execute("INSERT INTO ops.job_requests (type, payload) VALUES ('SEND_MESSAGE', '{}') RETURNING id::text").fetchone()[0]
        conn.execute("INSERT INTO ops.job_requests (type, payload) VALUES ('RECOMPUTE_INTEL', '{}')")  # no worker yet: left alone
    assert jobs.dispatch_requests() == 2
    assert sorted(sent) == sorted([([classify, 1], "agents"), ([answer, 1], "messaging")])
    # the worker died: after 30 minutes the job is claimed again, as attempt 2
    with db.connection() as conn:
        conn.execute("UPDATE ops.job_requests SET locked_at = now() - interval '31 minutes' WHERE id = %s", (classify,))
    sent.clear()
    assert jobs.dispatch_requests() == 1 and sent == [([classify, 2], "agents")]
    assert scalar(db, "SELECT status::text FROM ops.job_requests WHERE type = 'RECOMPUTE_INTEL'") == "PENDING"


class Cloud:
    """The Cloud API as the sender sees it: answers with a message id, or refuses."""
    name, automatic = "WA_API", True

    def __init__(self, error: SendError | None = None):
        self.error, self.sent = error, []

    def send(self, phone, body, template):
        if self.error:
            raise self.error
        self.sent.append(phone)
        return SendResult("SENT", f"wamid.{uuid.uuid4().hex}")


def campaign_id(w):
    return scalar(w.pool, "SELECT id::text FROM app.campaigns WHERE order_id = %s", (w.order,))


def sent_this_month(w, who):
    return scalar(w.pool, "SELECT listings_sent FROM app.contact_cap_counters WHERE contact_id = %s", (w.people[who],))


def message_states(w):
    return sorted(r[0] for r in every(w.pool, "SELECT status::text FROM app.messages WHERE direction = 'OUT'"))


def test_without_an_approved_template_a_person_sends_the_campaign(world):
    w = world
    with w.pool.connection() as conn:
        conn.execute("UPDATE config.message_templates SET meta_status = 'PENDING' WHERE key LIKE 'aaa_itest_%%'", ())
    out = campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=Cloud())
    assert out["queued"] == 3
    assert {tuple(r) for r in every(w.pool, "SELECT status::text, channel::text FROM app.messages WHERE direction = 'OUT'")} == {("PENDING_STAFF", "WA_LINK")}


def test_trouble_that_passes_keeps_messages_queued(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=Cloud())
    for error in (SendError("token expired", fatal=True), SendError("WhatsApp is down", retry=True)):
        out = sender.flush(w.pool, NOW, channel=Cloud(error))
        assert out["sent"] == 0 and out["failed"] == 0 and out["held"]
        assert message_states(w) == ["QUEUED"] * 3
    ch = Cloud()
    assert sender.flush(w.pool, NOW, channel=ch)["sent"] == 3
    assert len(ch.sent) == 3 and message_states(w) == ["SENT"] * 3


def test_a_refused_message_fails_and_gives_its_cap_slot_back(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=Cloud())
    assert sent_this_month(w, "ali") == 1
    assert sender.flush(w.pool, NOW, channel=Cloud(SendError("not a WhatsApp number")))["failed"] == 3
    assert message_states(w) == ["FAILED"] * 3 and sent_this_month(w, "ali") == 0
    # put off for a day, then given up
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.messages SET status = 'QUEUED'")
    late = NOW + timedelta(hours=25)
    assert sender.flush(w.pool, late, channel=Cloud(SendError("busy", retry=True)))["failed"] == 3


@pytest.mark.parametrize("change", [
    "UPDATE app.listings SET blocked_at = now() WHERE id = %(listing)s",
    "UPDATE app.listings SET status = 'PAUSED' WHERE id = %(listing)s",
    "UPDATE app.listings SET archived_at = now() WHERE id = %(listing)s",
    "UPDATE app.campaigns SET archived_at = now() WHERE order_id = %(order)s",
    "UPDATE app.campaigns SET status = 'PAUSED' WHERE order_id = %(order)s",
])
def test_nothing_goes_out_for_a_listing_or_campaign_that_is_off(world, change):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=Cloud())
    with w.pool.connection() as conn:
        conn.execute(change, {"listing": w.listing, "order": w.order})
    ch = Cloud()
    assert sender.flush(w.pool, NOW, channel=ch)["sent"] == 0
    assert not ch.sent and message_states(w) == ["QUEUED"] * 3


def test_a_deleted_contact_is_never_messaged(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=Cloud())
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.contacts SET archived_at = now() WHERE id = %s", (w.people["ali"],))
    out = sender.flush(w.pool, NOW, channel=Cloud())
    assert (out["sent"], out["dropped"]) == (2, 1) and sent_this_month(w, "ali") == 0


def test_tick_closes_a_full_package_even_when_its_campaign_is_paused(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    with w.pool.connection() as conn:  # staff added the last leads by hand
        conn.execute("UPDATE app.campaigns SET status = 'PAUSED' WHERE order_id = %s", (w.order,))
        conn.execute("UPDATE app.orders SET delivered_count = lead_count WHERE id = %s", (w.order,))
    assert campaign.tick(w.pool, NOW)["ended"] == 1
    assert scalar(w.pool, "SELECT status::text FROM app.orders WHERE id = %s", (w.order,)) == "COMPLETED"
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "DONE"
    assert message_states(w) == []  # nobody is messaged for it any more
    assert scalar(w.pool, "SELECT count(*) FROM ops.notifications WHERE user_id = %s AND type = 'ORDER_ENDED'", (w.user,)) == 1


def test_tick_ends_the_paused_campaign_of_a_sold_listing(world):
    w = world
    campaign.start(w.pool, {"orderId": w.order}, NOW, generate=no_ai, channel=LINK)
    with w.pool.connection() as conn:  # as the web app leaves it when the customer marks it sold
        conn.execute("UPDATE app.campaigns SET status = 'PAUSED' WHERE order_id = %s", (w.order,))
        conn.execute("UPDATE app.orders SET status = 'EXPIRED' WHERE id = %s", (w.order,))
    campaign.tick(w.pool, NOW)
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "DONE"


def test_tick_starts_the_campaign_once_the_listing_is_live_again(world):
    w = world
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.listings SET status = 'PAUSED' WHERE id = %s", (w.listing,))
    assert campaign.tick(w.pool, NOW)["started"] == 0
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.listings SET status = 'APPROVED' WHERE id = %s", (w.listing,))
    assert campaign.tick(w.pool, NOW)["started"] == 1
    assert scalar(w.pool, "SELECT status::text FROM app.campaigns WHERE order_id = %s", (w.order,)) == "RUNNING"
    assert campaign.tick(w.pool, NOW)["started"] == 0
    # one staff paused stays paused
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.campaigns SET status = 'PAUSED' WHERE order_id = %s", (w.order,))
    assert campaign.tick(w.pool, NOW)["started"] == 0


def invite(w, who, status="SELECTED") -> str:
    with w.pool.connection() as conn:
        return conn.execute(
            "INSERT INTO app.prospect_outreach (master_listing_id, contact_id, selected_by_id, status) VALUES (%s, %s, %s, %s) RETURNING id::text",
            (w.ads[who], w.people[who], w.user, status)).fetchone()[0]


def test_a_refused_seller_invite_waits_for_a_person(world):
    w = world
    pid = invite(w, "ali")
    prospect.start(w.pool, {"prospectOutreachId": pid}, NOW, generate=no_ai, channel=Cloud())
    sender.flush(w.pool, NOW, channel=Cloud(SendError("refused")))
    assert one(w.pool, "SELECT status::text, channel::text FROM app.messages WHERE prospect_outreach_id = %s", (pid,)) == ("PENDING_STAFF", "WA_LINK")


def test_seller_hears_when_their_listing_is_live(world):
    w = world
    pid = invite(w, "ali", "CONVERTED")
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.prospect_outreach SET converted_listing_id = %s WHERE id = %s", (w.listing, pid))
        conn.execute("UPDATE app.listings SET status = 'UNDER_REVIEW' WHERE id = %s", (w.listing,))
    job = {"kind": "listing_live", "listingId": w.listing, "signupUrl": "https://panel.example/signup"}
    assert replies.send(w.pool, job, NOW, channel=LINK) == {"skipped": "listing not live"}
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.listings SET status = 'APPROVED' WHERE id = %s", (w.listing,))
    # nothing from them in the last 24 hours: WhatsApp takes no free text, so a person sends it
    assert replies.send(w.pool, job, NOW, channel=Cloud())["channel"] == "WA_LINK"
    reply(w, "ali", "haan laga dein", at=NOW - timedelta(hours=2))
    assert replies.send(w.pool, job, NOW, channel=Cloud())["channel"] == "WA_API"
    body = scalar(w.pool, "SELECT body FROM app.messages WHERE prospect_outreach_id = %s LIMIT 1", (pid,))
    assert body.startswith("Assalam o Alaikum Ali! Aap ki property (10 Marla house, Itest Sector)") and "https://panel.example/signup" in body
    # never to someone who asked us to stop
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.contacts SET dnc = true WHERE id = %s", (w.people["ali"],))
    assert replies.send(w.pool, job, NOW, channel=LINK)["outcome"] == "dnc"


FORM_JOB = {"kind": "seller_form", "formUrl": "https://panel.example/f"}


def test_seller_gets_the_form_for_what_their_ad_left_out(world):
    w = world
    pid = invite(w, "ali", "INTERESTED")
    job = {**FORM_JOB, "prospectOutreachId": pid}
    first = replies.send(w.pool, job, NOW, channel=LINK)
    assert first["outcome"] == "queued"
    body = scalar(w.pool, "SELECT body FROM app.messages WHERE id = %s", (first["message"],))
    token = re.search(r"https://panel\.example/f/(\S+)", body).group(1)
    status, expires = one(w.pool, """SELECT p.status::text, f.expires_at FROM app.prospect_outreach p JOIN app.form_links f ON f.prospect_outreach_id = p.id
                                     WHERE p.id = %s AND f.token_hash = %s""", (pid, hashlib.sha256(token.encode()).hexdigest()))
    assert (status, expires) == ("FORM_SENT", NOW + timedelta(days=14))
    # sent again: the unsent message and its link are replaced, so one link works at a time
    second = replies.send(w.pool, job, NOW + timedelta(minutes=5), channel=LINK)
    assert [r[0] for r in every(w.pool, "SELECT id::text FROM app.messages WHERE prospect_outreach_id = %s", (pid,))] == [second["message"]]
    assert scalar(w.pool, "SELECT count(*) FROM app.form_links WHERE prospect_outreach_id = %s AND expires_at > %s", (pid, NOW + timedelta(hours=1))) == 1
    # filled in: never asked again
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.form_links SET submitted_at = now() WHERE prospect_outreach_id = %s", (pid,))
    assert "skipped" in replies.send(w.pool, job, NOW, channel=LINK)


def test_no_form_for_a_seller_who_asked_us_to_stop(world):
    w = world
    pid = invite(w, "dnc", "REPLIED")
    assert replies.send(w.pool, {**FORM_JOB, "prospectOutreachId": pid}, NOW, channel=LINK)["outcome"] == "dnc"
    assert scalar(w.pool, "SELECT count(*) FROM app.form_links WHERE prospect_outreach_id = %s", (pid,)) == 0
    assert "skipped" in replies.send(w.pool, {**FORM_JOB, "prospectOutreachId": invite(w, "ali", "STOPPED")}, NOW, channel=LINK)


@pytest.mark.parametrize(("panel", "needs_review", "jobs"), [(None, True, 0), ("https://panel.example/", False, 1)])
def test_a_sellers_yes_sends_the_form_when_we_know_the_address(world, monkeypatch, panel, needs_review, jobs):
    w = world
    monkeypatch.setattr(get_settings(), "panel_site_url", panel)
    pid = invite(w, "ali", "REPLIED")
    msg = reply(w, "ali", "ji haan laga dein")
    with w.pool.connection() as conn:
        conn.execute("UPDATE app.messages SET prospect_outreach_id = %s WHERE id = %s", (pid, msg))
    classifier.classify(w.pool, {"messageId": msg}, NOW, generate=ai_says({"intent": "INTERESTED", "confidence": 0.97}))
    assert one(w.pool, "SELECT p.status::text, m.needs_review FROM app.prospect_outreach p, app.messages m WHERE p.id = %s AND m.id = %s", (pid, msg)) == ("INTERESTED", needs_review)
    rows = every(w.pool, "SELECT payload FROM ops.job_requests WHERE type = 'SEND_MESSAGE'")
    assert len(rows) == jobs
    if jobs:
        assert rows[0][0] == {**FORM_JOB, "prospectOutreachId": pid}
