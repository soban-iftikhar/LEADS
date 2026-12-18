"""SEND_MESSAGE jobs: answers to buyers' questions and 30-day follow-ups.

Created by the classifier (a sure QUESTION) and by a person in the Replies inbox ("Let AI answer",
"Follow up in 30 days"). Payload: {messageId: the buyer's reply, contactId, kind: ai_answer | follow_up}.
"""

import logging
from datetime import datetime

from psycopg_pool import ConnectionPool

from leads import appsettings
from leads.agents import ai
from leads.jobs.errors import JobSkipped
from leads.messaging import outbox, templates
from leads.messaging.channel import MessageChannel, channel_for
from leads.messaging.rules import in_service_window
from leads.messaging.wa_link import WaLinkChannel
from leads.settings import get_settings

log = logging.getLogger(__name__)

THREAD_MESSAGES = 12
# a follow-up only goes to someone whose conversation is still open
FOLLOW_UP_STATUSES = ("SENT", "REPLIED", "NO_REPLY", "QUEUED")


def send(pool: ConnectionPool, payload: dict, now: datetime, generate: ai.Generate | None = None,
         channel: MessageChannel | None = None) -> dict:
    kind = payload.get("kind")
    if kind not in ("ai_answer", "follow_up"):
        raise JobSkipped(f"Unknown message kind: {kind!r}.")
    s = get_settings()
    with pool.connection() as conn:
        m = conn.execute(
            """SELECT m.id::text, m.contact_id::text, m.body, m.campaign_target_id::text, c.name, c.dnc,
                      t.status::text, cp.listing_id::text, cp.status::text
               FROM app.messages m JOIN app.contacts c ON c.id = m.contact_id
               LEFT JOIN app.campaign_targets t ON t.id = m.campaign_target_id
               LEFT JOIN app.campaigns cp ON cp.id = t.campaign_id
               WHERE m.id = %s""", (payload.get("messageId"),)).fetchone()
        if not m:
            raise JobSkipped("That reply is gone.")
        msg_id, contact_id, question, target_id, name, dnc, target_status, listing_id, campaign_status = m
        if dnc:
            return {"skipped": "do not contact"}
        if not listing_id:
            raise JobSkipped("This reply isn't from a campaign, so there's no property to talk about.")
        facts = templates.listing_facts(conn, listing_id)
        if not facts or facts.status != "APPROVED":
            return {"skipped": "listing not live"}
        cfg = appsettings.outreach(conn)
        thread = conn.execute(
            """SELECT direction::text, body FROM app.messages
               WHERE campaign_target_id = %s AND status NOT IN ('QUEUED', 'PENDING_STAFF', 'FAILED')
               ORDER BY created_at DESC LIMIT %s""", (target_id, THREAD_MESSAGES)).fetchall()[::-1]
        last_in = outbox.last_inbound_at(conn, contact_id)
    ch = channel or channel_for(cfg.channel, s)
    # outside WhatsApp's 24-hour window the Cloud API only takes approved templates: a person sends it instead
    free_text_ok = not ch.automatic or in_service_window(last_in, now)

    if kind == "ai_answer":
        gen = generate if generate is not None else ai.default_generate()
        text = ai.answer_question(gen, question, thread, facts.for_ai(templates.listing_link(s, facts.slug)))
        if not text:
            with pool.connection() as conn:
                conn.execute("UPDATE app.messages SET needs_review = true WHERE id = %s AND intent IS NOT NULL", (msg_id,))
            return {"review": "the listing doesn't answer it"}
        draft = outbox.Draft(contact_id, text, None, campaign_target_id=target_id)
        use = ch if free_text_ok else WaLinkChannel()
    else:
        if campaign_status != "RUNNING" or target_status not in FOLLOW_UP_STATUSES:
            return {"skipped": "conversation closed"}
        with pool.connection() as conn:
            # the Cloud API needs a Meta-approved follow-up; without one a person sends it
            t, use = templates.pick(conn, "FOLLOW_UP", cloud=ch.automatic), ch
            if not t and ch.automatic:
                t, use = templates.pick(conn, "FOLLOW_UP", cloud=False), WaLinkChannel()
        if not t:
            raise JobSkipped("No active FOLLOW_UP template.")
        draft = outbox.Draft(contact_id, templates.fill(t, templates.buyer_values(facts, name, s)), t.id, campaign_target_id=target_id)

    with pool.connection() as conn, conn.transaction():
        outcome, out_id = outbox.queue(conn, draft, use, cfg.buyer_cap, now)
    return {"kind": kind, "outcome": outcome.value, "message": out_id, "channel": use.name}
