"""Every outbound message is created here, inside the caller's transaction (SPEC_00 3.6).

Before a message exists: the contact is not on the do-not-contact list, has a number we can still
read, and (for a property sent to a buyer) is under this month's cap. The cap counter is checked and
raised in the same transaction, with the contact row locked, so two workers can't both slip past it.
Quiet hours and the daily limit are the sender's job: nothing goes out at night, but it can wait.
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from psycopg import Connection

from leads.messaging.channel import MessageChannel
from leads.messaging.rules import karachi_day_start, month_start


class Outcome(StrEnum):
    QUEUED = "queued"
    DNC = "dnc"  # on the do-not-contact list, or deleted from Contacts
    CAP = "cap"  # already sent this month's number of properties
    NO_PHONE = "no_phone"  # number purged or never known


@dataclass(frozen=True)
class Draft:
    contact_id: str
    body: str
    template_id: str | None = None
    campaign_target_id: str | None = None
    prospect_outreach_id: str | None = None
    # buyer outreach: this message offers one more property this month (DR-13)
    counts_toward_cap: bool = False


def queue(conn: Connection, d: Draft, channel: MessageChannel, cap: int, now: datetime) -> tuple[Outcome, str | None]:
    """Creates the message (QUEUED for the Cloud API, PENDING_STAFF for the send queue) or says why not."""
    c = conn.execute("SELECT dnc OR archived_at IS NOT NULL, phone_enc IS NOT NULL FROM app.contacts WHERE id = %s FOR UPDATE",
                     (d.contact_id,)).fetchone()
    if not c:
        return Outcome.NO_PHONE, None
    dnc, has_phone = c
    if dnc:
        return Outcome.DNC, None
    if not has_phone:
        return Outcome.NO_PHONE, None
    if d.counts_toward_cap:
        period = month_start(now)
        conn.execute(
            """INSERT INTO app.contact_cap_counters (contact_id, period_start, listings_sent) VALUES (%s, %s, 0)
               ON CONFLICT (contact_id, period_start) DO NOTHING""", (d.contact_id, period))
        sent = conn.execute(
            "SELECT listings_sent FROM app.contact_cap_counters WHERE contact_id = %s AND period_start = %s FOR UPDATE",
            (d.contact_id, period)).fetchone()[0]
        if sent >= cap:
            return Outcome.CAP, None
        conn.execute(
            "UPDATE app.contact_cap_counters SET listings_sent = listings_sent + 1 WHERE contact_id = %s AND period_start = %s",
            (d.contact_id, period))
    status = "QUEUED" if channel.automatic else "PENDING_STAFF"
    msg_id = conn.execute(
        """INSERT INTO app.messages (contact_id, direction, channel, campaign_target_id, prospect_outreach_id,
                                     template_id, body, status, created_at)
           VALUES (%s, 'OUT', %s::app."Channel", %s, %s, %s, %s, %s::app."MessageStatus", %s)
           RETURNING id::text""",
        (d.contact_id, channel.name, d.campaign_target_id, d.prospect_outreach_id, d.template_id, d.body, status, now),
    ).fetchone()[0]
    return Outcome.QUEUED, msg_id


def started_today(conn: Connection, channel_name: str, now: datetime) -> int:
    """Outbound messages this channel has started today (Karachi day), for the daily limit."""
    return conn.execute(
        """SELECT count(*) FROM app.messages
           WHERE direction = 'OUT' AND channel = %s::app."Channel" AND created_at >= %s AND status <> 'FAILED'""",
        (channel_name, karachi_day_start(now))).fetchone()[0]


def cancel_unsent(conn: Connection, campaign_id: str) -> int:
    """Takes back a campaign's messages nobody has sent yet (finished campaign). A first message about
    the property (a BUYER_CAMPAIGN template) gives its cap slot back."""
    rows = conn.execute(
        """WITH gone AS (
               DELETE FROM app.messages m USING app.campaign_targets t
               WHERE m.campaign_target_id = t.id AND t.campaign_id = %s
                 AND m.direction = 'OUT' AND m.status IN ('QUEUED', 'PENDING_STAFF')
               RETURNING m.contact_id, m.created_at, m.template_id)
           SELECT g.contact_id, g.created_at, coalesce(mt.purpose::text = 'BUYER_CAMPAIGN', false)
           FROM gone g LEFT JOIN config.message_templates mt ON mt.id = g.template_id""", (campaign_id,)).fetchall()
    for contact_id, created_at, counted in rows:
        if counted:
            give_back_cap(conn, contact_id, created_at)
    return len(rows)


def give_back_cap(conn: Connection, contact_id: str, created_at: datetime) -> None:
    conn.execute(
        """UPDATE app.contact_cap_counters SET listings_sent = greatest(listings_sent - 1, 0)
           WHERE contact_id = %s AND period_start = %s""", (contact_id, month_start(created_at)))


def last_inbound_at(conn: Connection, contact_id: str) -> datetime | None:
    return conn.execute("SELECT max(created_at) FROM app.messages WHERE contact_id = %s AND direction = 'IN'",
                        (contact_id,)).fetchone()[0]
