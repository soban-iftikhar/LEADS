"""Order lifecycle (DR-11): a package ends when its leads are all delivered or its 60-day window closes.

Undelivered leads at the end of the window are paid back pro rata (app.cashbacks, PENDING until an
admin pays it). The customer is told through the same notification rows the web app renders
(src/server/modules/notifications/service.ts: ORDER_ENDING, ORDER_ENDED).
"""

import math
from datetime import datetime, timedelta

from psycopg import Connection
from psycopg.types.json import Jsonb

from leads.messaging.outbox import cancel_unsent

ENDING_NOTICE_DAYS = 3


def notify(conn: Connection, user_id: str, kind: str, payload: dict) -> None:
    conn.execute("INSERT INTO ops.notifications (user_id, type, payload) VALUES (%s, %s, %s)",
                 (user_id, kind, Jsonb(payload)))


def stop_campaign(conn: Connection, order_id: str, now: datetime) -> int:
    """Ends the order's campaign and takes back its unsent messages. Returns how many were taken back."""
    row = conn.execute(
        """UPDATE app.campaigns SET status = 'DONE', ended_at = %s
           WHERE order_id = %s AND status <> 'DONE' RETURNING id::text""", (now, order_id)).fetchone()
    return cancel_unsent(conn, row[0]) if row else 0


def undelivered(lead_count: int, delivered: int) -> int:
    return max(0, lead_count - delivered)


def cashback_pkr(lead_count: int, delivered: int, price_per_lead: int) -> int:
    return undelivered(lead_count, delivered) * int(price_per_lead)


def finish_order(conn: Connection, order_id: str, now: datetime) -> str | None:
    """Ends an ACTIVE order: COMPLETED when every lead arrived, else EXPIRED with cashback for the rest.
    Returns the new status, or None when the order was not active (already finished: nothing happens)."""
    r = conn.execute(
        """SELECT o.customer_id::text, o.lead_count, o.delivered_count, o.price_per_lead_pkr, p.name
           FROM app.orders o JOIN config.package_plans p ON p.id = o.package_plan_id
           WHERE o.id = %s AND o.status = 'ACTIVE' FOR UPDATE OF o""", (order_id,)).fetchone()
    if not r:
        return None
    customer_id, lead_count, delivered, per_lead, plan = r
    status = "COMPLETED" if delivered >= lead_count else "EXPIRED"
    conn.execute("UPDATE app.orders SET status = %s::app.\"OrderStatus\", updated_at = %s WHERE id = %s", (status, now, order_id))
    stop_campaign(conn, order_id, now)
    missing = undelivered(lead_count, delivered)
    if missing:
        conn.execute(
            """INSERT INTO app.cashbacks (order_id, undelivered_count, amount_pkr) VALUES (%s, %s, %s)
               ON CONFLICT (order_id) DO NOTHING""", (order_id, missing, cashback_pkr(lead_count, delivered, per_lead)))
    notify(conn, customer_id, "ORDER_ENDED", {"orderId": order_id, "planName": plan, "deliveredCount": delivered, "leadCount": lead_count})
    return status


def close_expired(conn: Connection, now: datetime) -> dict[str, int]:
    """Every active order whose window has closed."""
    ids = [r[0] for r in conn.execute(
        "SELECT id::text FROM app.orders WHERE status = 'ACTIVE' AND window_ends_at <= %s ORDER BY window_ends_at",
        (now,)).fetchall()]
    out = {"COMPLETED": 0, "EXPIRED": 0}
    for order_id in ids:
        status = finish_order(conn, order_id, now)
        if status:
            out[status] += 1
    return out


def days_left(ends_at: datetime, now: datetime) -> int:
    return max(1, math.ceil((ends_at - now).total_seconds() / 86400))


def warn_ending(conn: Connection, now: datetime) -> int:
    """One ORDER_ENDING notice per order, a few days before its window closes."""
    rows = conn.execute(
        """SELECT o.id::text, o.customer_id::text, o.window_ends_at, p.name
           FROM app.orders o JOIN config.package_plans p ON p.id = o.package_plan_id
           WHERE o.status = 'ACTIVE' AND o.window_ends_at > %s AND o.window_ends_at <= %s
             AND o.delivered_count < o.lead_count
             AND NOT EXISTS (SELECT 1 FROM ops.notifications n
                             WHERE n.user_id = o.customer_id AND n.type = 'ORDER_ENDING' AND n.payload->>'orderId' = o.id::text)""",
        (now, now + timedelta(days=ENDING_NOTICE_DAYS))).fetchall()
    for order_id, customer_id, ends_at, plan in rows:
        notify(conn, customer_id, "ORDER_ENDING", {"orderId": order_id, "planName": plan, "daysLeft": days_left(ends_at, now)})
    return len(rows)
