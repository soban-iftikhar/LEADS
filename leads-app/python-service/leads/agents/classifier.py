"""Reply classifier (SPEC_00 4.5): what a reply means, and what happens next.

CLASSIFY_MESSAGE jobs come from the WhatsApp webhook (payload waMessageId) and from replies a person
logs in the send queue (payload messageId). A sure reading acts at once:
  STOP / ANGRY     do-not-contact, and their unsent messages are taken back
  INTERESTED       buyer: delivered as a lead; seller: gets our form for what their ad
                   left out when PANEL_SITE_URL is set, else waits for the team
  NOT_INTERESTED   closed
  QUESTION         a buyer's question is answered by the AI from the listing's facts (SEND_MESSAGE job)
Anything else, a reading below the threshold, or no AI configured: the reply waits in the Replies
inbox for a person (needs_review), and nothing happens automatically.
"""

import logging
from dataclasses import dataclass
from datetime import datetime

from psycopg import Connection
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from leads import appsettings
from leads.agents import ai
from leads.agents.delivery import Delivered, deliver_from_target
from leads.jobs.errors import JobSkipped
from leads.messaging.outbox import give_back_cap
from leads.messaging.rules import is_stop_request
from leads.settings import get_settings

log = logging.getLogger(__name__)

CONTEXT_DAYS = 30  # a reply answers the last message we sent this person within this time


@dataclass(frozen=True)
class Reply:
    id: str
    contact_id: str
    body: str
    target_id: str | None
    prospect_id: str | None
    our_message: str | None
    title: str | None


def _load(conn: Connection, payload: dict) -> Reply | None:
    key, value = ("wa_message_id", payload["waMessageId"]) if payload.get("waMessageId") else ("id", payload.get("messageId"))
    if not value:
        raise JobSkipped("No message given.")
    m = conn.execute(
        f"""SELECT id::text, contact_id::text, body, intent, needs_review, campaign_target_id::text,
                   prospect_outreach_id::text, created_at
            FROM app.messages WHERE {key} = %s AND direction = 'IN' FOR UPDATE""", (value,)).fetchone()
    if not m:
        raise JobSkipped("That reply is not stored.")
    msg_id, contact_id, body, intent, needs_review, target_id, prospect_id, at = m
    if intent is not None or needs_review:
        return None  # already read (a retried job, or a person got there first)
    last = conn.execute(
        """SELECT campaign_target_id::text, prospect_outreach_id::text, body FROM app.messages
           WHERE contact_id = %s AND direction = 'OUT' AND created_at <= %s AND created_at > %s - make_interval(days => %s)
             AND status NOT IN ('QUEUED', 'PENDING_STAFF', 'FAILED')
           ORDER BY (campaign_target_id IS NOT NULL OR prospect_outreach_id IS NOT NULL) DESC, created_at DESC LIMIT 1""",
        (contact_id, at, at, CONTEXT_DAYS)).fetchone()
    our_message = last[2] if last else None
    if not target_id and not prospect_id and last:
        target_id, prospect_id = last[0], last[1]
        conn.execute("UPDATE app.messages SET campaign_target_id = %s, prospect_outreach_id = %s WHERE id = %s",
                     (target_id, prospect_id, msg_id))
    title = None
    if target_id:
        title = conn.execute(
            """SELECT l.title FROM app.campaign_targets t JOIN app.campaigns cp ON cp.id = t.campaign_id
               JOIN app.listings l ON l.id = cp.listing_id WHERE t.id = %s""", (target_id,)).fetchone()[0]
        conn.execute("UPDATE app.campaign_targets SET status = 'REPLIED', updated_at = now() WHERE id = %s AND status IN ('SENT', 'NO_REPLY')",
                     (target_id,))
    elif prospect_id:
        title = conn.execute(
            "SELECT ml.title FROM app.prospect_outreach p JOIN master.listings ml ON ml.id = p.master_listing_id WHERE p.id = %s",
            (prospect_id,)).fetchone()[0]
        conn.execute("UPDATE app.prospect_outreach SET status = 'REPLIED', updated_at = now() WHERE id = %s AND status IN ('CONTACTED', 'NO_REPLY')",
                     (prospect_id,))
    return Reply(msg_id, contact_id, body, target_id, prospect_id, our_message, title)


def classify(pool: ConnectionPool, payload: dict, now: datetime, generate: ai.Generate | None = None) -> dict:
    with pool.connection() as conn, conn.transaction():
        r = _load(conn, payload)
    if not r:
        return {"skipped": "already read"}
    if is_stop_request(r.body):
        reading, model = ai.Reading("STOP", 1.0), "keywords"
    else:
        gen = generate if generate is not None else ai.default_generate()
        reading, model = ai.classify_reply(gen, r.body, r.our_message, r.title), ai.model_name()
    with pool.connection() as conn, conn.transaction():
        threshold = appsettings.outreach(conn).ai_threshold
        return apply(conn, r, reading, model, threshold, now)


def _review(conn: Connection, r: Reply, why: str) -> dict:
    conn.execute("UPDATE app.messages SET needs_review = true WHERE id = %s", (r.id,))
    return {"message": r.id, "review": why}


def stop_contact(conn: Connection, contact_id: str, reason: str, now: datetime) -> int:
    """Do-not-contact, for good (DR-13): flag the contact and take back anything not yet sent to them."""
    conn.execute("UPDATE app.contacts SET dnc = true, dnc_reason = %s::app.\"DncReason\", dnc_at = %s WHERE id = %s AND NOT dnc",
                 (reason, now, contact_id))
    gone = conn.execute(
        """WITH gone AS (DELETE FROM app.messages WHERE contact_id = %s AND direction = 'OUT' AND status IN ('QUEUED', 'PENDING_STAFF')
                         RETURNING created_at, template_id)
           SELECT g.created_at, coalesce(mt.purpose::text = 'BUYER_CAMPAIGN', false)
           FROM gone g LEFT JOIN config.message_templates mt ON mt.id = g.template_id""", (contact_id,)).fetchall()
    for created_at, counted in gone:
        if counted:
            give_back_cap(conn, contact_id, created_at)
    conn.execute("UPDATE app.campaign_targets SET status = 'STOPPED', updated_at = %s WHERE contact_id = %s AND status IN ('QUEUED', 'SENT', 'REPLIED', 'NO_REPLY')",
                 (now, contact_id))
    conn.execute("UPDATE app.prospect_outreach SET status = 'STOPPED', updated_at = %s WHERE contact_id = %s AND status NOT IN ('CONVERTED', 'DECLINED', 'STOPPED')",
                 (now, contact_id))
    return len(gone)


def _seller_yes(conn: Connection, r: Reply, now: datetime) -> dict:
    """The first yes sends our form (DR-63). A yes after that, or without a panel address to link to, is
    for a person. Someone whose listing is already made keeps that status."""
    status = conn.execute("SELECT status::text FROM app.prospect_outreach WHERE id = %s FOR UPDATE", (r.prospect_id,)).fetchone()[0]
    if status in ("CONVERTED", "STOPPED"):
        return _review(conn, r, f"seller already {status.lower()}")
    s = get_settings()
    form_url = s.link_for_people(s.panel_site_url, "/f")
    if status == "FORM_SENT" or not form_url:
        if status != "FORM_SENT":
            conn.execute("UPDATE app.prospect_outreach SET status = 'INTERESTED', updated_at = %s WHERE id = %s", (now, r.prospect_id))
        return _review(conn, r, "seller interested: the team follows up")
    conn.execute("UPDATE app.prospect_outreach SET status = 'INTERESTED', updated_at = %s WHERE id = %s", (now, r.prospect_id))
    queued = conn.execute(
        """INSERT INTO ops.job_requests (type, payload, dedupe_key) VALUES ('SEND_MESSAGE', %s, %s)
           ON CONFLICT (dedupe_key) DO NOTHING RETURNING id""",
        (Jsonb({"kind": "seller_form", "prospectOutreachId": r.prospect_id, "formUrl": form_url}), f"seller-form:{r.prospect_id}")).fetchone()
    if not queued:
        return _review(conn, r, "the form was already sent once")
    return {"message": r.id, "intent": "INTERESTED", "form": "queued"}


def apply(conn: Connection, r: Reply, reading: ai.Reading | None, model: str, threshold: float, now: datetime) -> dict:
    if reading is None:
        return _review(conn, r, "no AI reading")
    conn.execute("UPDATE app.messages SET intent = %s::app.\"Intent\", intent_confidence = %s, classifier_model = %s WHERE id = %s",
                 (reading.intent, round(reading.confidence, 3), model[:80], r.id))
    if reading.confidence < threshold:
        return _review(conn, r, f"unsure ({reading.confidence:.2f})")
    intent = reading.intent
    if intent in ("STOP", "ANGRY"):
        stop_contact(conn, r.contact_id, "STOP_REQUEST" if intent == "STOP" else "ANGRY_REPLY", now)
        return {"message": r.id, "intent": intent, "dnc": True}
    if intent == "INTERESTED":
        if r.target_id:
            res = deliver_from_target(conn, r.target_id, r.body, reading, now)
            if res.outcome == Delivered.ON_HOLD:
                return _review(conn, r, "customer not active")
            return {"message": r.id, "intent": intent, "lead": res.lead_id, "outcome": res.outcome.value}
        if r.prospect_id:
            return _seller_yes(conn, r, now)
        return _review(conn, r, "interested, but in no campaign")
    if intent == "NOT_INTERESTED":
        if r.target_id:
            conn.execute("UPDATE app.campaign_targets SET status = 'NOT_INTERESTED', updated_at = %s WHERE id = %s", (now, r.target_id))
        if r.prospect_id:
            conn.execute("UPDATE app.prospect_outreach SET status = 'DECLINED', updated_at = %s WHERE id = %s", (now, r.prospect_id))
        return {"message": r.id, "intent": intent}
    # a buyer's question about the property; a seller's questions about LEADS go to the team
    if intent == "QUESTION" and r.target_id:
        conn.execute(
            """INSERT INTO ops.job_requests (type, payload, dedupe_key) VALUES ('SEND_MESSAGE', %s, %s)
               ON CONFLICT (dedupe_key) DO NOTHING""",
            (Jsonb({"messageId": r.id, "contactId": r.contact_id, "kind": "ai_answer"}), f"answer:{r.id}"))
        return {"message": r.id, "intent": intent, "answer": "queued"}
    return _review(conn, r, intent.lower())
