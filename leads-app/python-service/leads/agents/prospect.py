"""Seller invites (PRS-1): Invite on Properties > Selection starts a PROSPECT_START job.

The seller of the portal ad gets one message saying LEADS can find buyers for their property. It
does not count toward the buyers' monthly cap (it offers them nothing to buy), but do-not-contact
always applies. Their reply is read by the classifier like any other.
"""

from datetime import datetime

from psycopg_pool import ConnectionPool

from leads import appsettings
from leads.agents import ai
from leads.jobs.errors import JobSkipped
from leads.messaging import outbox, templates
from leads.messaging.channel import MessageChannel, channel_for
from leads.messaging.rules import format_pkr
from leads.messaging.wa_link import WaLinkChannel
from leads.settings import get_settings


def start(pool: ConnectionPool, payload: dict, now: datetime, generate: ai.Generate | None = None,
          channel: MessageChannel | None = None) -> dict:
    with pool.connection() as conn:
        p = conn.execute(
            """SELECT p.id::text, p.status::text, p.contact_id::text, c.name, ml.title, ml.price_pkr, ml.locality, ml.city,
                      ml.size_value, ml.size_unit, ml.category,
                      EXISTS (SELECT 1 FROM app.messages m WHERE m.prospect_outreach_id = p.id AND m.direction = 'OUT')
               FROM app.prospect_outreach p
               JOIN app.contacts c ON c.id = p.contact_id
               JOIN master.listings ml ON ml.id = p.master_listing_id
               WHERE p.id = %s""", (payload.get("prospectOutreachId"),)).fetchone()
        if not p:
            raise JobSkipped("That invite is gone.")
        pid, status, contact_id, name, title, price, locality, city, size_value, size_unit, category, messaged = p
        if status != "SELECTED" or messaged:
            return {"skipped": f"already {status.lower()}"}
        cfg = appsettings.outreach(conn)
        ch = channel or channel_for(cfg.channel, get_settings())
        t, use = templates.pick(conn, "PROSPECT_SELLER", cloud=ch.automatic), ch
        if not t and ch.automatic:
            # no Meta-approved invite yet: a person sends it from the send queue
            t, use = templates.pick(conn, "PROSPECT_SELLER", cloud=False), WaLinkChannel()
    if not t:
        raise JobSkipped("No active PROSPECT_SELLER template.")
    values = {"seller_name": name, "buyer_name": name, "listing_title": title, "price": format_pkr(price),
              "area": locality, "city": city}
    base = templates.fill(t, values)
    body = base
    if not use.automatic:
        gen = generate if generate is not None else ai.default_generate()
        facts = {"title": title, "type": category.replace("_", " "), "price": format_pkr(price), "area": locality,
                 "city": city, "size": f"{float(size_value):g} {size_unit.lower()}" if size_value is not None else None}
        body = ai.write_first_touch(gen, base, facts, name, to="seller") or base
    with pool.connection() as conn, conn.transaction():
        locked = conn.execute("SELECT status::text FROM app.prospect_outreach WHERE id = %s FOR UPDATE", (pid,)).fetchone()
        if not locked or locked[0] != "SELECTED":
            return {"skipped": "changed meanwhile"}
        outcome, msg_id = outbox.queue(conn, outbox.Draft(contact_id, body, t.id, prospect_outreach_id=pid), use, cfg.buyer_cap, now)
        if outcome == outbox.Outcome.DNC or outcome == outbox.Outcome.NO_PHONE:
            conn.execute("UPDATE app.prospect_outreach SET status = 'STOPPED', updated_at = %s WHERE id = %s", (now, pid))
    return {"prospect": pid, "outcome": outcome.value, "message": msg_id, "channel": use.name}
