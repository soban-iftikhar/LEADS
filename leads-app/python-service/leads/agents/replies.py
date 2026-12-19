"""SEND_MESSAGE jobs: answers to buyers' questions, 30-day follow-ups, the form for a seller who said yes,
and "your property is live".

Created by the classifier (a sure QUESTION) and by a person in the Replies inbox ("Let AI answer",
"Follow up in 30 days"). Payload: {messageId: the buyer's reply, contactId, kind: ai_answer | follow_up}.
Approving a listing we made from a seller's ad (DR-62) sends {kind: listing_live, listingId, signupUrl}.
A seller who said yes (DR-63): {kind: seller_form, prospectOutreachId, formUrl: the address before the token}.
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta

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
    if kind == "listing_live":
        return listing_live(pool, payload, now, channel)
    if kind == "seller_form":
        return seller_form(pool, payload, now, channel)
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
        if not facts or not facts.live:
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


def live_text(name: str | None, title: str, area: str, link: str | None, signup_url: str | None) -> str:
    """What a seller hears when the listing we made for them is live, and how to take it over."""
    lines = [f"Assalam o Alaikum{f' {name}' if name else ''}! Aap ki property ({title}, {area}) ab LEADS par live hai."]
    if link:
        lines.append(link)
    if signup_url:
        lines.append(f"Isay khud manage karne ke liye isi WhatsApp number se account banayein: {signup_url}")
    lines.append("Agar listing hatani ho to isi message ka jawab dein.")
    return "\n".join(lines)


def listing_live(pool: ConnectionPool, payload: dict, now: datetime, channel: MessageChannel | None = None) -> dict:
    """Tells the seller. They said yes on WhatsApp, so inside its 24-hour window this is plain text;
    later a person sends it from the send queue."""
    s = get_settings()
    with pool.connection() as conn, conn.transaction():
        p = conn.execute(
            """SELECT p.id::text, p.contact_id::text, c.name FROM app.prospect_outreach p
               JOIN app.contacts c ON c.id = p.contact_id WHERE p.converted_listing_id = %s FOR UPDATE OF p""",
            (payload.get("listingId"),)).fetchone()
        if not p:
            raise JobSkipped("This listing wasn't made from a seller's ad.")
        prospect_id, contact_id, name = p
        facts = templates.listing_facts(conn, payload["listingId"])
        if not facts or not facts.live:
            return {"skipped": "listing not live"}
        cfg = appsettings.outreach(conn)
        ch = channel or channel_for(cfg.channel, s)
        use = ch if not ch.automatic or in_service_window(outbox.last_inbound_at(conn, contact_id), now) else WaLinkChannel()
        body = live_text(name, facts.title, facts.area, templates.listing_link(s, facts.slug), payload.get("signupUrl"))
        outcome, out_id = outbox.queue(conn, outbox.Draft(contact_id, body, prospect_outreach_id=prospect_id), use, cfg.buyer_cap, now)
    return {"kind": "listing_live", "outcome": outcome.value, "message": out_id, "channel": use.name}


FORM_DAYS = 14
# a seller we reached and who hasn't said stop; a second request sends a new link
FORM_STATUSES = ("CONTACTED", "REPLIED", "INTERESTED", "FORM_SENT", "NO_REPLY", "DECLINED")


def form_text(name: str | None, title: str, area: str, link: str) -> str:
    return "\n".join([
        f"Shukriya{f' {name}' if name else ''}! Aap ki property ({title}, {area}) ko LEADS par lagane ke liye kuch details baqi hain.",
        f"Is link par 2 minute mein bhar dein: {link}",
        f"Yeh link sirf aap ke liye hai aur {FORM_DAYS} din tak chalega.",
    ])


def seller_form(pool: ConnectionPool, payload: dict, now: datetime, channel: MessageChannel | None = None) -> dict:
    """A link to the form with their property's fields. Only a hash of the token is kept; an older
    link that wasn't used ends, and an unsent message that carried it is taken back."""
    base = payload.get("formUrl")
    if not base:
        raise JobSkipped("No form address given.")
    s = get_settings()
    with pool.connection() as conn, conn.transaction():
        p = conn.execute(
            """SELECT p.id::text, p.status::text, p.contact_id::text, p.master_listing_id::text, c.name, ml.title, ml.locality
               FROM app.prospect_outreach p JOIN app.contacts c ON c.id = p.contact_id
               JOIN master.listings ml ON ml.id = p.master_listing_id
               WHERE p.id = %s FOR UPDATE OF p""", (payload.get("prospectOutreachId"),)).fetchone()
        if not p:
            raise JobSkipped("That seller is gone.")
        prospect_id, status, contact_id, ad_id, name, title, area = p
        if status not in FORM_STATUSES:
            return {"skipped": f"already {status.lower()}"}
        if conn.execute("SELECT 1 FROM app.form_links WHERE prospect_outreach_id = %s AND submitted_at IS NOT NULL", (prospect_id,)).fetchone():
            return {"skipped": "form already filled in"}
        conn.execute("UPDATE app.form_links SET expires_at = %s WHERE prospect_outreach_id = %s AND submitted_at IS NULL AND expires_at > %s",
                     (now, prospect_id, now))
        conn.execute("DELETE FROM app.messages WHERE prospect_outreach_id = %s AND direction = 'OUT' AND status IN ('QUEUED', 'PENDING_STAFF')",
                     (prospect_id,))
        cfg = appsettings.outreach(conn)
        ch = channel or channel_for(cfg.channel, s)
        # plain text is only allowed inside WhatsApp's 24-hour window; later a person sends it
        use = ch if not ch.automatic or in_service_window(outbox.last_inbound_at(conn, contact_id), now) else WaLinkChannel()
        token = secrets.token_urlsafe(32)
        body = form_text(name, title, area, f"{base.rstrip('/')}/{token}")
        outcome, out_id = outbox.queue(conn, outbox.Draft(contact_id, body, prospect_outreach_id=prospect_id), use, cfg.buyer_cap, now)
        if outcome == outbox.Outcome.QUEUED:
            conn.execute(
                """INSERT INTO app.form_links (token_hash, kind, contact_id, master_listing_id, prospect_outreach_id, expires_at)
                   VALUES (%s, 'PROSPECT_DETAILS', %s, %s, %s, %s)""",
                (hashlib.sha256(token.encode()).hexdigest(), contact_id, ad_id, prospect_id, now + timedelta(days=FORM_DAYS)))
            conn.execute("UPDATE app.prospect_outreach SET status = 'FORM_SENT', updated_at = %s WHERE id = %s", (now, prospect_id))
    return {"kind": "seller_form", "outcome": outcome.value, "message": out_id, "channel": use.name}
