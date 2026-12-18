"""Integration: the outreach loop on the test database, with a fake AI and the wa.me channel.

campaign start -> people picked -> messages wait in the send queue -> a person sends them ->
replies are read -> leads delivered, do-not-contact honoured -> the package ends.
"""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from psycopg.types.json import Jsonb

from leads.agents import billing, campaign, classifier, prospect, replies
from leads.crypto import encrypt_phone, hash_phone
from leads.jobs import tasks as jobs
from leads.messaging import sender
from leads.messaging.wa_link import WaLinkChannel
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
