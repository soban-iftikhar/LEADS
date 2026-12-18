"""Lead delivery (DR-10): one buyer + one property, delivered once, to the listing's customer.

A lead counts toward the package while the order still owes leads. The delivery that fills the
package ends it at once, so no more messages go out for it. Runs inside the caller's transaction.
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from psycopg import Connection

from leads.agents.ai import Reading
from leads.agents.billing import finish_order, notify


class Delivered(StrEnum):
    DELIVERED = "delivered"
    DUPLICATE = "duplicate"  # this buyer is already a lead for this property
    ON_HOLD = "on_hold"  # the customer is suspended; a person decides later


@dataclass(frozen=True)
class Result:
    outcome: Delivered
    lead_id: str | None = None
    counted: bool = False


def deliver_from_target(conn: Connection, target_id: str, said: str | None, reading: Reading | None, now: datetime,
                        source: str = "CAMPAIGN_REPLY") -> Result:
    r = conn.execute(
        """SELECT t.contact_id::text, cp.listing_id::text, cp.order_id::text, l.customer_id::text, u.status::text,
                  o.status::text, o.lead_count, o.delivered_count, c.name, l.title, coalesce(loc.name, '')
           FROM app.campaign_targets t
           JOIN app.campaigns cp ON cp.id = t.campaign_id
           JOIN app.orders o ON o.id = cp.order_id
           JOIN app.listings l ON l.id = cp.listing_id
           JOIN app.users u ON u.id = l.customer_id
           JOIN app.contacts c ON c.id = t.contact_id
           LEFT JOIN config.localities loc ON loc.id = l.locality_id
           WHERE t.id = %s FOR UPDATE OF o""", (target_id,)).fetchone()
    if not r:
        raise LookupError(f"campaign target {target_id} not found")
    contact_id, listing_id, order_id, customer_id, customer_status, order_status, lead_count, delivered, name, title, area = r
    if customer_status != "ACTIVE":
        return Result(Delivered.ON_HOLD)
    counts = order_status == "ACTIVE" and delivered < lead_count
    rd = reading or Reading("INTERESTED", 1.0)
    row = conn.execute(
        """INSERT INTO app.leads (contact_id, listing_id, customer_id, order_id, source, counts_toward_order,
                                  buyer_name, budget_min_pkr, budget_max_pkr, timeline, delivered_at)
           VALUES (%s, %s, %s, %s, %s::app."LeadSource", %s, %s, %s, %s, %s, %s)
           ON CONFLICT (contact_id, listing_id) DO NOTHING RETURNING id::text""",
        (contact_id, listing_id, customer_id, order_id, source, counts, name, rd.budget_min_pkr, rd.budget_max_pkr,
         rd.timeline, now)).fetchone()
    if not row:
        return Result(Delivered.DUPLICATE)
    lead_id = row[0]
    # a lead is no longer a stranger's number: it is kept past the 60-day purge
    conn.execute("UPDATE app.contacts SET purge_at = NULL WHERE id = %s", (contact_id,))
    conn.execute("UPDATE app.campaign_targets SET status = 'CONVERTED', updated_at = %s WHERE id = %s", (now, target_id))
    notify(conn, customer_id, "LEAD_DELIVERED", {"leadId": lead_id, "buyerName": name or "A buyer", "listingTitle": title,
                                                 "localityName": area, "said": said})
    if counts:
        conn.execute("UPDATE app.orders SET delivered_count = delivered_count + 1, updated_at = %s WHERE id = %s", (now, order_id))
        if delivered + 1 >= lead_count:
            finish_order(conn, order_id, now)
    return Result(Delivered.DELIVERED, lead_id, counts)
