"""messaging.flush_queue: sends QUEUED Cloud API messages, one short transaction each (SPEC_00 5.3).

Never during quiet hours, never for a paused or finished campaign, never to someone who asked us to
stop after the message was queued. Messages for the send queue (PENDING_STAFF) are not touched here.
"""

import logging
from datetime import datetime

from psycopg import Connection
from psycopg_pool import ConnectionPool

from leads import appsettings
from leads.crypto import decrypt_phone
from leads.messaging import outbox, templates
from leads.messaging.channel import MessageChannel, SendError, TemplateCall, channel_for
from leads.messaging.rules import format_pkr, in_quiet_hours
from leads.settings import get_settings

log = logging.getLogger(__name__)

FLUSH_LIMIT = 20

NEXT_QUEUED = """
SELECT m.id::text, m.contact_id::text, m.body, m.template_id::text, m.campaign_target_id::text,
       m.prospect_outreach_id::text, m.created_at, c.phone_enc, c.dnc, c.name
FROM app.messages m
JOIN app.contacts c ON c.id = m.contact_id
LEFT JOIN app.campaign_targets t ON t.id = m.campaign_target_id
LEFT JOIN app.campaigns cp ON cp.id = t.campaign_id
WHERE m.direction = 'OUT' AND m.channel = 'WA_API' AND m.status = 'QUEUED'
  AND (cp.id IS NULL OR cp.status = 'RUNNING')
ORDER BY m.created_at
LIMIT 1
FOR UPDATE OF m SKIP LOCKED
"""


def template_values(conn: Connection, target_id: str | None, prospect_id: str | None, name: str | None) -> dict:
    """The values of a queued template message, worked out again at send time from the same rows."""
    s = get_settings()
    if target_id:
        listing_id = conn.execute(
            "SELECT cp.listing_id::text FROM app.campaign_targets t JOIN app.campaigns cp ON cp.id = t.campaign_id WHERE t.id = %s",
            (target_id,)).fetchone()[0]
        facts = templates.listing_facts(conn, listing_id)
        return templates.buyer_values(facts, name, s) if facts else {"buyer_name": name}
    if prospect_id:
        r = conn.execute(
            """SELECT ml.title, ml.price_pkr, ml.locality, ml.city FROM app.prospect_outreach p
               JOIN master.listings ml ON ml.id = p.master_listing_id WHERE p.id = %s""", (prospect_id,)).fetchone()
        return {"seller_name": name, "buyer_name": name, "listing_title": r[0], "price": format_pkr(r[1]), "area": r[2], "city": r[3]}
    return {"buyer_name": name}


def mark_sent(conn: Connection, msg_id: str, wa_message_id: str | None, target_id: str | None, prospect_id: str | None,
              now: datetime) -> None:
    """The message went out: so did the campaign's first touch, or the seller's invite."""
    conn.execute("UPDATE app.messages SET status = 'SENT', wa_message_id = %s, sent_at = %s WHERE id = %s",
                 (wa_message_id, now, msg_id))
    if target_id:
        conn.execute("UPDATE app.campaign_targets SET status = 'SENT', updated_at = %s WHERE id = %s AND status = 'QUEUED'",
                     (now, target_id))
    if prospect_id:
        conn.execute("UPDATE app.prospect_outreach SET status = 'CONTACTED', updated_at = %s WHERE id = %s AND status = 'SELECTED'",
                     (now, prospect_id))


def flush(pool: ConnectionPool, now: datetime, channel: MessageChannel | None = None, limit: int = FLUSH_LIMIT) -> dict:
    s = get_settings()
    with pool.connection() as conn:
        cfg = appsettings.outreach(conn)
    if in_quiet_hours(now, cfg.quiet_hours):
        return {"sent": 0, "quiet": True}
    ch = channel or channel_for("WA_API", s)
    if not ch.automatic:
        return {"sent": 0, "skipped": "Cloud API not configured"}
    sent = failed = dropped = 0
    for _ in range(limit):
        with pool.connection() as conn, conn.transaction():
            row = conn.execute(NEXT_QUEUED).fetchone()
            if not row:
                break
            msg_id, contact_id, body, template_id, target_id, prospect_id, created_at, phone_enc, dnc, name = row
            if dnc or not phone_enc:
                # put on do-not-contact (or the number purged) after this was queued: it never goes
                counted = conn.execute(
                    """SELECT coalesce((SELECT purpose::text = 'BUYER_CAMPAIGN' FROM config.message_templates
                                        WHERE id = %s), false)""", (template_id,)).fetchone()[0]
                conn.execute("DELETE FROM app.messages WHERE id = %s", (msg_id,))
                if counted:
                    outbox.give_back_cap(conn, contact_id, created_at)
                dropped += 1
                continue
            t = templates.by_id(conn, template_id) if template_id else None
            call: TemplateCall | None = None
            if t and t.wa_name and t.meta_status == "APPROVED":
                call = templates.call_for(t, template_values(conn, target_id, prospect_id, name))
            try:
                res = ch.send(decrypt_phone(phone_enc, s.phone_enc_key), body, call)
            except SendError as e:
                log.warning("message %s not sent: %s", msg_id, e)
                conn.execute("UPDATE app.messages SET status = 'FAILED' WHERE id = %s", (msg_id,))
                failed += 1
                if e.fatal:
                    break
                continue
            mark_sent(conn, msg_id, res.wa_message_id, target_id, prospect_id, now)
            sent += 1
    return {"sent": sent, "failed": failed, "dropped": dropped}
