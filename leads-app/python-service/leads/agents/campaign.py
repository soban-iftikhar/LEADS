"""Campaign agent (DR-14, SPEC_00 5.3): finds buyers for a paid package and messages them in batches.

start()  CAMPAIGN_START job: a payment was confirmed, an admin started a campaign by hand, or resumed one.
tick()   every 15 minutes: close full packages, start the campaigns that should be running and aren't,
         then per running campaign: end it when its package is full or closed, pick more people when
         the queue runs low, and queue the next batch of messages.

Messages are written outside database transactions (Gemini can take seconds) and stored inside
short ones, through the outbox, which checks do-not-contact and the monthly cap.
"""

import logging
from dataclasses import dataclass
from datetime import datetime

from psycopg import Connection
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from leads import appsettings
from leads.agents import ai, matching
from leads.agents.billing import finish_order, stop_campaign
from leads.jobs.errors import JobSkipped
from leads.messaging import outbox, templates
from leads.messaging.channel import MessageChannel, channel_for
from leads.messaging.rules import in_quiet_hours
from leads.messaging.wa_link import WaLinkChannel
from leads.settings import get_settings

log = logging.getLogger(__name__)

BATCH_PER_TICK = 10  # messages one campaign queues per tick
POOL_SCAN_LIMIT = 3000  # portal ads read per planning round


@dataclass(frozen=True)
class CampaignState:
    id: str
    order_id: str
    listing_id: str
    status: str
    params: matching.MatchParams
    order_status: str
    window_ends_at: datetime | None
    lead_count: int
    delivered: int
    listing_status: str
    listing_live: bool  # approved, not blocked or deleted
    customer_active: bool


def _state(conn: Connection, campaign_id: str) -> CampaignState | None:
    r = conn.execute(
        """SELECT cp.id::text, cp.order_id::text, cp.listing_id::text, cp.status::text, cp.match_params,
                  o.status::text, o.window_ends_at, o.lead_count, o.delivered_count, l.status::text,
                  (l.status = 'APPROVED' AND l.blocked_at IS NULL AND l.archived_at IS NULL), u.status = 'ACTIVE'
           FROM app.campaigns cp
           JOIN app.orders o ON o.id = cp.order_id
           JOIN app.listings l ON l.id = cp.listing_id
           JOIN app.users u ON u.id = l.customer_id
           WHERE cp.id = %s AND cp.archived_at IS NULL""", (campaign_id,)).fetchone()
    if not r:
        return None
    return CampaignState(r[0], r[1], r[2], r[3], matching.MatchParams.from_json(r[4]), r[5], r[6], r[7], r[8], r[9], r[10], r[11])


# --- start -----------------------------------------------------------------------------------

def start(pool: ConnectionPool, payload: dict, now: datetime, generate: ai.Generate | None = None,
          channel: MessageChannel | None = None) -> dict:
    """Creates or restarts the order's campaign, picks its first people and queues the first batch."""
    with pool.connection() as conn, conn.transaction():
        order_id = payload.get("orderId")
        if not order_id and payload.get("campaignId"):
            row = conn.execute("SELECT order_id::text FROM app.campaigns WHERE id = %s", (payload["campaignId"],)).fetchone()
            order_id = row[0] if row else None
        if not order_id:
            raise JobSkipped("No order given.")
        o = conn.execute(
            """SELECT o.status::text, o.listing_id::text, o.window_starts_at, o.window_ends_at,
                      l.status::text, l.blocked_at IS NULL AND l.archived_at IS NULL, u.status::text
               FROM app.orders o JOIN app.listings l ON l.id = o.listing_id JOIN app.users u ON u.id = l.customer_id
               WHERE o.id = %s FOR UPDATE OF o""", (order_id,)).fetchone()
        if not o:
            raise JobSkipped("Order not found.")
        order_status, listing_id, starts_at, ends_at, listing_status, listing_shown, customer_status = o
        if order_status != "ACTIVE":
            raise JobSkipped(f"The order is {order_status.lower().replace('_', ' ')}, not paid and running.")
        if ends_at and ends_at <= now:
            raise JobSkipped("The package window has already closed.")
        if listing_status != "APPROVED" or not listing_shown:
            raise JobSkipped(f"The listing is not live ({listing_status.lower().replace('_', ' ')}).")
        if customer_status != "ACTIVE":
            raise JobSkipped("The customer's account is not active.")
        params = matching.MatchParams.from_json(payload.get("matchParams")).to_json()
        row = conn.execute(
            """INSERT INTO app.campaigns (order_id, listing_id, status, match_params, started_at)
               VALUES (%s, %s, 'RUNNING', %s, %s)
               ON CONFLICT (order_id) DO UPDATE
                 SET status = 'RUNNING', started_at = coalesce(app.campaigns.started_at, EXCLUDED.started_at)
                 WHERE app.campaigns.status <> 'DONE'
               RETURNING id::text""", (order_id, listing_id, Jsonb(params), now)).fetchone()
        if not row:
            raise JobSkipped("This campaign has finished.")
        campaign_id = row[0]
    return run(pool, campaign_id, now, generate, channel)


# --- one campaign, one round -------------------------------------------------------------------

def run(pool: ConnectionPool, campaign_id: str, now: datetime, generate: ai.Generate | None = None,
        channel: MessageChannel | None = None) -> dict:
    """One round for a running campaign: end it if its work is over, pick people, queue a batch."""
    with pool.connection() as conn, conn.transaction():
        c = _state(conn, campaign_id)
        if not c or c.status != "RUNNING":
            return {"campaign": campaign_id, "skipped": "not running"}
        if c.order_status != "ACTIVE" or c.delivered >= c.lead_count or (c.window_ends_at and c.window_ends_at <= now):
            ended = finish_order(conn, c.order_id, now) if c.order_status == "ACTIVE" else None
            if not ended:
                stop_campaign(conn, c.order_id, now)
            return {"campaign": campaign_id, "finished": ended or "stopped"}
        if c.listing_status == "SOLD":
            stop_campaign(conn, c.order_id, now)  # SPEC_00 3.4: a sold listing stops its campaigns
            return {"campaign": campaign_id, "finished": "listing sold"}
        if not c.listing_live or not c.customer_active:
            return {"campaign": campaign_id, "skipped": "listing not live or customer not active"}
        planned = plan(conn, c, now)
        cfg = appsettings.outreach(conn)
    ch = channel or channel_for(cfg.channel, get_settings())
    if ch.automatic and in_quiet_hours(now, cfg.quiet_hours):
        return {"campaign": campaign_id, "planned": planned, "queued": 0, "quiet": True}
    gen = generate if generate is not None else ai.default_generate()
    return {"campaign": campaign_id, "planned": planned, **send_batch(pool, c, cfg, ch, gen, now)}


def _waiting(conn: Connection, campaign_id: str) -> int:
    """People picked who haven't been sent anything yet."""
    return conn.execute(
        """SELECT count(*) FROM app.campaign_targets t
           WHERE t.campaign_id = %s AND t.status = 'QUEUED'
             AND NOT EXISTS (SELECT 1 FROM app.messages m WHERE m.campaign_target_id = t.id AND m.direction = 'OUT')""",
        (campaign_id,)).fetchone()[0]


POOL_SQL = """
SELECT k.contact_id::text, l.id::text, l.category, l.price_pkr,
       coalesce(l.locality_id = %(loc)s OR (l.locality_id IS NULL AND lower(l.locality) = lower(%(loc_name)s)), false),
       l.latitude, l.longitude, l.listed_at, s.propensity_score
FROM intel.seller_contact_links k
JOIN master.listings l ON l.id = k.master_listing_id
JOIN app.contacts c ON c.id = k.contact_id
LEFT JOIN intel.listing_scores s ON s.master_listing_id = l.id
WHERE NOT c.dnc AND c.archived_at IS NULL AND c.phone_enc IS NOT NULL
  AND c.phone_hash IS DISTINCT FROM %(owner_hash)s
  AND l.archived_at IS NULL AND l.purpose = 'sale'
  AND l.category = ANY(%(cats)s)
  AND l.price_pkr BETWEEN %(lo)s AND %(hi)s
  AND (l.region_id = %(region)s OR (l.region_id IS NULL AND lower(l.city) = lower(%(city)s)))
  AND NOT EXISTS (SELECT 1 FROM app.campaign_targets t WHERE t.campaign_id = %(campaign)s AND t.contact_id = k.contact_id)
  AND NOT EXISTS (SELECT 1 FROM app.leads x WHERE x.contact_id = k.contact_id AND x.listing_id = %(listing)s)
ORDER BY abs(l.price_pkr - %(price)s)
LIMIT %(limit)s
"""


def plan(conn: Connection, c: CampaignState, now: datetime) -> int:
    """Picks more people when fewer than the leads still owed are waiting. Returns how many were added."""
    want = matching.to_plan(c.lead_count, c.delivered, _waiting(conn, c.id), c.params)
    if want < 1:
        return 0
    s = conn.execute(
        """SELECT l.category, l.sub_type, l.price_pkr, l.lat, l.lng, l.region_id, l.locality_id,
                  coalesce(loc.name, ''), rg.name, u.phone_hash
           FROM app.listings l JOIN config.regions rg ON rg.id = l.region_id
           JOIN app.users u ON u.id = l.customer_id
           LEFT JOIN config.localities loc ON loc.id = l.locality_id
           WHERE l.id = %s""", (c.listing_id,)).fetchone()
    if not s or not s[2]:
        return 0
    subject = matching.Subject(s[0], s[1], int(s[2]), float(s[3]) if s[3] is not None else None,
                               float(s[4]) if s[4] is not None else None)
    lo, hi = matching.price_band(subject.price_pkr, c.params.price_window_pct)
    rows = conn.execute(POOL_SQL, {
        "loc": s[6], "loc_name": s[7], "owner_hash": s[9], "cats": matching.categories_for(subject, c.params),
        "lo": lo, "hi": hi, "region": s[5], "city": s[8], "campaign": c.id, "listing": c.listing_id,
        "price": subject.price_pkr, "limit": POOL_SCAN_LIMIT}).fetchall()
    candidates = [matching.Candidate(r[0], r[1], r[2], int(r[3]), bool(r[4]), float(r[5]) if r[5] is not None else None,
                                     float(r[6]) if r[6] is not None else None, r[7], float(r[8]) if r[8] is not None else None)
                  for r in rows]
    added = 0
    for contact_id, master_id, sc in matching.rank(subject, candidates, c.params, now, want):
        cur = conn.execute(
            """INSERT INTO app.campaign_targets (campaign_id, contact_id, source_master_listing_id, score, created_at, updated_at)
               VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (campaign_id, contact_id) DO NOTHING""",
            (c.id, contact_id, master_id, sc, now, now))
        added += cur.rowcount
    if added:
        log.info("campaign %s: picked %s people", c.id, added)
    return added


# --- sending ---------------------------------------------------------------------------------

SKIP_STATUS = {outbox.Outcome.DNC: "SKIPPED_DNC", outbox.Outcome.CAP: "SKIPPED_CAP",
               # number purged since they were picked: they can't be reached either
               outbox.Outcome.NO_PHONE: "SKIPPED_DNC"}


def send_batch(pool: ConnectionPool, c: CampaignState, cfg: appsettings.Outreach, ch: MessageChannel,
               generate: ai.Generate | None, now: datetime) -> dict:
    with pool.connection() as conn:
        template = templates.pick(conn, "BUYER_CAMPAIGN", cloud=ch.automatic)
        if not template and ch.automatic:
            # Meta approved none yet: a person sends these from the send queue, as with invites and follow-ups
            template, ch = templates.pick(conn, "BUYER_CAMPAIGN", cloud=False), WaLinkChannel()
        if not template:
            log.warning("campaign %s: no active BUYER_CAMPAIGN template, nothing sent", c.id)
            return {"queued": 0, "skipped": "no usable template"}
        room = get_settings().outreach_daily_send_limit - outbox.started_today(conn, ch.name, now)
        if room <= 0:
            return {"queued": 0, "limit": "daily send limit reached"}
        facts = templates.listing_facts(conn, c.listing_id)
        picked = conn.execute(
            """SELECT t.id::text, t.contact_id::text, ct.name FROM app.campaign_targets t
               JOIN app.contacts ct ON ct.id = t.contact_id
               WHERE t.campaign_id = %s AND t.status = 'QUEUED'
                 AND NOT EXISTS (SELECT 1 FROM app.messages m WHERE m.campaign_target_id = t.id AND m.direction = 'OUT')
               ORDER BY t.score DESC, t.id LIMIT %s""", (c.id, min(BATCH_PER_TICK, room))).fetchall()
    if not facts or not picked:
        return {"queued": 0}
    s = get_settings()
    link = templates.listing_link(s, facts.slug)
    drafts = []
    for target_id, contact_id, name in picked:
        base = templates.fill(template, templates.buyer_values(facts, name, s))
        # the Cloud API sends the approved template word for word; a person can send a personal version
        body = base if ch.automatic else (ai.write_first_touch(generate, base, facts.for_ai(link), name) or base)
        drafts.append(outbox.Draft(contact_id, body, template.id, campaign_target_id=target_id, counts_toward_cap=True))

    queued = skipped = 0
    for d in drafts:
        with pool.connection() as conn, conn.transaction():
            still = conn.execute(
                """SELECT 1 FROM app.campaign_targets t WHERE t.id = %s AND t.status = 'QUEUED'
                     AND NOT EXISTS (SELECT 1 FROM app.messages m WHERE m.campaign_target_id = t.id AND m.direction = 'OUT')
                   FOR UPDATE SKIP LOCKED""", (d.campaign_target_id,)).fetchone()
            if not still:
                continue
            outcome, _ = outbox.queue(conn, d, ch, cfg.buyer_cap, now)
            if outcome == outbox.Outcome.QUEUED:
                queued += 1
            else:
                skipped += 1
                conn.execute("UPDATE app.campaign_targets SET status = %s::app.\"TargetStatus\", updated_at = %s WHERE id = %s",
                             (SKIP_STATUS[outcome], now, d.campaign_target_id))
    return {"queued": queued, "skipped": skipped}


# --- every 15 minutes ----------------------------------------------------------------------------

def settle(pool: ConnectionPool, now: datetime) -> int:
    """Ends every full package, also one that staff filled by hand or whose campaign is paused, and the
    campaigns left behind by a package that ended elsewhere (a sold listing). Returns packages ended."""
    with pool.connection() as conn, conn.transaction():
        full = conn.execute("SELECT id::text FROM app.orders WHERE status = 'ACTIVE' AND delivered_count >= lead_count").fetchall()
        ended = sum(1 for (order_id,) in full if finish_order(conn, order_id, now))
        for (order_id,) in conn.execute(
                """SELECT cp.order_id::text FROM app.campaigns cp JOIN app.orders o ON o.id = cp.order_id
                   WHERE cp.status <> 'DONE' AND o.status IN ('COMPLETED', 'EXPIRED', 'CANCELLED')""").fetchall():
            stop_campaign(conn, order_id, now)
    return ended


def start_missing(pool: ConnectionPool, now: datetime) -> int:
    """Starts the campaign of every running package that has none (DR-62): its listing was in review,
    paused or blocked when the package was paid, and is live now."""
    with pool.connection() as conn:
        orders = [r[0] for r in conn.execute(
            """SELECT o.id::text FROM app.orders o
               JOIN app.listings l ON l.id = o.listing_id JOIN app.users u ON u.id = l.customer_id
               LEFT JOIN app.campaigns cp ON cp.order_id = o.id
               WHERE o.status = 'ACTIVE' AND o.archived_at IS NULL AND o.delivered_count < o.lead_count
                 AND o.window_starts_at <= %(now)s AND o.window_ends_at > %(now)s
                 AND l.status = 'APPROVED' AND l.blocked_at IS NULL AND l.archived_at IS NULL AND u.status = 'ACTIVE'
                 AND (cp.id IS NULL OR (cp.status = 'PLANNED' AND cp.archived_at IS NULL))
               ORDER BY o.window_starts_at""", {"now": now}).fetchall()]
    started = 0
    for order_id in orders:
        try:
            start(pool, {"orderId": order_id}, now)
            started += 1
        except JobSkipped as e:
            log.info("order %s: campaign not started: %s", order_id, e)
        except Exception:  # noqa: BLE001 - one broken order must not stop the others
            log.exception("order %s: campaign start failed", order_id)
    return started


def tick(pool: ConnectionPool, now: datetime) -> dict:
    ended, started = settle(pool, now), start_missing(pool, now)
    with pool.connection() as conn:
        ids = [r[0] for r in conn.execute(
            "SELECT id::text FROM app.campaigns WHERE status = 'RUNNING' AND archived_at IS NULL ORDER BY started_at").fetchall()]
    results = []
    for campaign_id in ids:
        try:
            results.append(run(pool, campaign_id, now))
        except Exception:  # noqa: BLE001 - one broken campaign must not stop the others
            log.exception("campaign %s round failed", campaign_id)
    return {"campaigns": len(ids), "started": started, "ended": ended, "queued": sum(r.get("queued", 0) for r in results)}


NO_REPLY_HOURS = 72


def no_reply_sweep(pool: ConnectionPool, now: datetime) -> dict:
    """People who got a message 72 hours ago and never answered (SPEC_00 5.3)."""
    with pool.connection() as conn, conn.transaction():
        targets = conn.execute(
            """UPDATE app.campaign_targets t SET status = 'NO_REPLY', updated_at = %(now)s
               WHERE t.status = 'SENT'
                 AND EXISTS (SELECT 1 FROM app.messages m WHERE m.campaign_target_id = t.id AND m.direction = 'OUT'
                             AND m.sent_at < %(now)s - make_interval(hours => %(h)s))
                 AND NOT EXISTS (SELECT 1 FROM app.messages m WHERE m.campaign_target_id = t.id AND m.direction = 'IN')""",
            {"now": now, "h": NO_REPLY_HOURS}).rowcount
        prospects = conn.execute(
            """UPDATE app.prospect_outreach p SET status = 'NO_REPLY', updated_at = %(now)s
               WHERE p.status = 'CONTACTED'
                 AND EXISTS (SELECT 1 FROM app.messages m WHERE m.prospect_outreach_id = p.id AND m.direction = 'OUT'
                             AND m.sent_at < %(now)s - make_interval(hours => %(h)s))
                 AND NOT EXISTS (SELECT 1 FROM app.messages m WHERE m.prospect_outreach_id = p.id AND m.direction = 'IN')""",
            {"now": now, "h": NO_REPLY_HOURS}).rowcount
    return {"targets": targets, "prospects": prospects}
