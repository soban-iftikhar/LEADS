import "server-only";
import { Prisma, type CampaignStatus, type Channel, type TargetStatus } from "@prisma/client";
import { listingRef } from "@/features/buyer/format";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDay } from "@/lib/format";
import type { Option } from "@/lib/options";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { SENT } from "@/server/modules/messaging/rules";
import { days, filterWhere, has, oneOf, refSearch, when, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { CUSTOMER, customerHas, customerName, onOff, tabCounts } from "./lists";

/** Campaigns (ADMIN_BUILD 6.5): one per paid order, finding buyers for its listing. */

const PILL: Record<CampaignStatus, { label: string; tone: PillTone }> = {
  PLANNED: { label: "Planned", tone: "info" },
  RUNNING: { label: "Running", tone: "ok" },
  PAUSED: { label: "Paused", tone: "warn" },
  DONE: { label: "Finished", tone: "neutral" },
};
const CHANNEL: Record<Channel, string> = { WA_API: "Cloud API", WA_LINK: "WhatsApp link" };
const TABS: Record<string, CampaignStatus> = { running: "RUNNING", paused: "PAUSED", planned: "PLANNED", finished: "DONE" };

const FILTERS: FilterMap<Prisma.CampaignWhereInput> = {
  channel: (v) => when(oneOf(v, ["WA_API", "WA_LINK"]), (channel) => ({ targets: { some: { messages: { some: { channel } } } } })),
  city: (v) => ({ listing: { region: { slug: v } } }),
  area: (v) => ({ listing: { locality: { slug: v } } }),
  started: (v) => when(days(v), (startedAt) => ({ startedAt })),
  ended: (v) => when(days(v), (endedAt) => ({ endedAt })),
};

const where = (p: ListParams, tab = p.tab): Prisma.CampaignWhereInput => ({
  AND: [
    archiveScope(tab),
    TABS[tab] ? { status: TABS[tab] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ listing: { title: has(p.q) } }, { listing: { customer: customerHas(p.q) } }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.CampaignOrderByWithRelationInput> = {
  property: (d) => ({ listing: { title: d } }),
  customer: (d) => ({ listing: { customer: { customer: { displayName: d } } } }),
  targets: (d) => ({ targets: { _count: d } }),
  started: (d) => ({ startedAt: { sort: d, nulls: "last" } }),
  ended: (d) => ({ endedAt: { sort: d, nulls: "last" } }),
  status: (d) => ({ status: d }),
};

type Counts = { campaign_id: string; sent: number; replies: number; channel: Channel | null };

/** Messages out and in per campaign, and the channel they went on. */
async function messageCounts(ids: string[]): Promise<Map<string, Counts>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<Counts[]>(Prisma.sql`
    SELECT t.campaign_id, count(*) FILTER (WHERE m.direction = 'OUT' AND m.status::text IN (${Prisma.join(SENT)}))::int AS sent,
           count(*) FILTER (WHERE m.direction = 'IN')::int AS replies, max(m.channel::text) AS channel
    FROM app.messages m JOIN app.campaign_targets t ON t.id = m.campaign_target_id
    WHERE t.campaign_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    GROUP BY t.campaign_id`);
  return new Map(rows.map((r) => [r.campaign_id, r]));
}

export async function listCampaigns(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.campaign.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { startedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        orderId: true,
        status: true,
        startedAt: true,
        endedAt: true,
        archivedAt: true,
        matchParams: true,
        listing: { select: { id: true, title: true, locality: { select: { name: true } }, customer: CUSTOMER } },
        order: { select: { _count: { select: { leads: { where: notArchived() } } } } },
        _count: { select: { targets: true } },
      },
    }),
    prisma.campaign.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.campaign.count({ where: where(p, t) })),
  ]);
  const [msgs, refused] = await Promise.all([messageCounts(rows.map((r) => r.id)), startErrors(rows.filter((r) => r.status === "PLANNED").map((r) => r.orderId))]);
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const m = msgs.get(r.id);
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("CP", r.id),
          order: shortRef("OR", r.orderId),
          property: r.listing.title,
          listing: listingRef(r.listing.id),
          area: r.listing.locality?.name ?? null,
          customer: customerName(r.listing.customer),
          channel: m?.channel ? CHANNEL[m.channel] : null,
          targets: r._count.targets,
          sent: m?.sent ?? 0,
          replies: m?.replies ?? 0,
          leads: r.order._count.leads,
          started: formatDay(r.startedAt),
          ended: formatDay(r.endedAt),
          status: refused.has(r.orderId) ? { label: "Didn't start", tone: "warn" } : PILL[r.status],
        },
        // planned and finished campaigns can't be switched
        toggle: r.status === "RUNNING" || r.status === "PAUSED" ? { on: r.status === "RUNNING", confirm: { title: "Pause this campaign?", text: "No more messages go out for this property until you set it to Running again.", label: "Pause" } } : undefined,
        // how wide it looks can change until it finishes; the next people it picks follow the new values
        values: r.status === "DONE" ? undefined : matchValues(r.matchParams),
      };
    }),
  };
}

/** Why the last start of a planned campaign was refused ("The listing is not live"), by order. */
async function startErrors(orderIds: string[]): Promise<Map<string, string>> {
  const jobs = await Promise.all(
    orderIds.map((orderId) => prisma.jobRequest.findFirst({ where: { type: "CAMPAIGN_START", payload: { path: ["orderId"], equals: orderId } }, orderBy: { createdAt: "desc" }, select: { status: true, error: true } })),
  );
  return new Map(orderIds.flatMap((id, i) => (jobs[i]?.status === "FAILED" ? [[id, jobs[i].error ?? "The worker couldn't start it."] as const] : [])));
}

const PEOPLE: [string, TargetStatus[]][] = [
  ["Waiting for their message", ["QUEUED"]],
  ["Messaged, no answer yet", ["SENT"]],
  ["Replied", ["REPLIED", "INTERESTED", "FORM_SENT", "FORM_SUBMITTED"]],
  ["Became leads", ["CONVERTED"]],
  ["Not interested", ["NOT_INTERESTED"]],
  ["No reply", ["NO_REPLY"]],
  ["Asked us to stop", ["STOPPED", "SKIPPED_DNC"]],
  ["Skipped: enough messages this month", ["SKIPPED_CAP"]],
];
const WORKER_STALE_MS = 5 * 60_000;

/** Who the campaign reached, and what is in its way when nothing goes out. */
export async function campaignDetails(id: string): Promise<RecordDetails> {
  const c = await prisma.campaign.findUnique({
    where: { id },
    select: { status: true, orderId: true, matchParams: true, listing: { select: { status: true, blockedAt: true, archivedAt: true, customer: { select: { status: true } } } }, order: { select: { leadCount: true, deliveredCount: true, windowEndsAt: true } } },
  });
  if (!c) throw notFound("We couldn't find that campaign.");
  const [groups, failed, errors, templates, beat] = await Promise.all([
    prisma.campaignTarget.groupBy({ by: ["status"], where: { campaignId: id }, _count: true }),
    prisma.message.count({ where: { campaignTarget: { campaignId: id }, direction: "OUT", status: "FAILED" } }),
    startErrors([c.orderId]),
    prisma.messageTemplate.count({ where: { ...notArchived(), active: true, purpose: "BUYER_CAMPAIGN" } }),
    prisma.heartbeat.findUnique({ where: { service: "beat" }, select: { beatAt: true } }),
  ]);
  const open = c.status === "PLANNED" || c.status === "RUNNING";
  const held = !open
    ? null
    : c.listing.status !== "APPROVED" || c.listing.blockedAt || c.listing.archivedAt
      ? "The listing isn't live"
      : c.listing.customer.status !== "ACTIVE"
        ? "The customer's account isn't active"
        : !templates
          ? "There is no active Buyer outreach template"
          : !beat || Date.now() - beat.beatAt.getTime() > WORKER_STALE_MS
            ? "The outreach worker isn't running"
            : c.status === "PLANNED"
              ? (errors.get(c.orderId) ?? null)
              : null;
  const m = matchValues(c.matchParams);
  const lines: [string, string | null][] = [
    ["On hold", held],
    ["Leads delivered", `${c.order.deliveredCount} of ${c.order.leadCount}`],
    ["Package ends", formatDay(c.order.windowEndsAt)],
    ["Looks for", `Owners of ${m.sameType === "yes" ? "the same type" : "similar properties"}, price within ${m.priceWindow}%, within ${m.radiusKm} km`],
    ...PEOPLE.map(([label, statuses]): [string, string | null] => {
      const n = groups.filter((g) => statuses.includes(g.status)).reduce((a, g) => a + g._count, 0);
      return [label, n ? String(n) : null];
    }),
    ["Couldn't be reached", failed ? String(failed) : null],
  ];
  return { lines: lines.flatMap(([label, value]) => (value ? [{ label, value }] : [])) };
}

export async function campaignStats(): Promise<StatSet> {
  const n = (w: Prisma.CampaignWhereInput) => prisma.campaign.count({ where: { ...notArchived(), ...w } });
  const inCampaign = { campaignTargetId: { not: null } } as const;
  const [all, planned, finished, running, paused, sent, replies, leads, buyers] = await Promise.all([
    n({}),
    n({ status: "PLANNED" }),
    n({ status: "DONE" }),
    n({ status: "RUNNING" }),
    n({ status: "PAUSED" }),
    prisma.message.count({ where: { direction: "OUT", status: { in: SENT }, ...inCampaign } }),
    prisma.message.count({ where: { direction: "IN", ...inCampaign } }),
    prisma.lead.count({ where: { ...notArchived(), source: { in: ["CAMPAIGN_REPLY", "CAMPAIGN_FORM"] } } }),
    prisma.campaignTarget.count(),
  ]);
  return {
    total: { label: "Total campaigns", value: all, icon: "send" },
    types: [
      { label: "Planned", value: planned, icon: "cal", tone: "info" },
      { label: "Finished", value: finished, icon: "flag", tone: "acc" },
    ],
    ends: onOff(running, paused, "Running", "Paused"),
    more: [
      { label: "Messages sent", value: sent, icon: "msg" },
      { label: "Replies", value: replies, icon: "chat", tone: "info" },
      { label: "Leads", value: leads, icon: "tray", tone: "acc" },
      { label: "Buyers picked", value: buyers, icon: "people" },
    ],
  };
}

/** Running or Paused; the worker is told through a job. Planned and finished campaigns are left alone. */
export async function setCampaignsRunning(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  const from = on ? ("PAUSED" as const) : ("RUNNING" as const);
  const rows = await prisma.campaign.findMany({ where: { id: { in: ids }, ...notArchived(), status: from }, select: { id: true, orderId: true, listing: { select: { title: true } } } });
  await prisma.$transaction(async (tx) => {
    for (const c of rows) {
      await tx.campaign.update({ where: { id: c.id }, data: { status: on ? "RUNNING" : "PAUSED" } });
      await tx.jobRequest.create({ data: { type: on ? "CAMPAIGN_START" : "CAMPAIGN_PAUSE", payload: { campaignId: c.id, orderId: c.orderId }, requestedById: actor.id } });
      await audit(tx, { actorId: actor.id, action: on ? "campaign.resumed" : "campaign.paused", entity: "campaign", entityId: c.id, before: { status: from }, summary: `${on ? "Resumed" : "Paused"} campaign · ${c.listing.title}`, ip: actor.ip });
    }
  });
  return rows.length;
}

/** For the numbers per filter. */
export const countCampaigns = (p: ListParams) => prisma.campaign.count({ where: where(p) });

// --- starting by hand (DR-58) and how wide a campaign looks ------------------------------------

/** What the form sends: price range %, distance km, exact type only. */
export type MatchInput = { priceWindow: number; radiusKm: number; sameType: boolean };

/** The outreach worker's defaults (python-service leads/agents/matching.py MatchParams). */
const MATCH_DEFAULTS = { price_window_pct: 25, radius_km: 5, same_type: false };

const matchJson = (m: MatchInput) => ({ price_window_pct: m.priceWindow, radius_km: m.radiusKm, same_type: m.sameType });

function matchValues(raw: Prisma.JsonValue): Record<string, string> {
  const j = { ...MATCH_DEFAULTS, ...(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) } as Record<string, unknown>;
  return { priceWindow: String(j.price_window_pct), radiusKm: String(j.radius_km), sameType: j.same_type === true ? "yes" : "no" };
}

/** A package that can get a campaign now: paid, its window open, its listing live, no campaign running yet. */
const startable = (now: Date): Prisma.OrderWhereInput => ({
  ...notArchived(),
  status: "ACTIVE",
  windowStartsAt: { lte: now },
  windowEndsAt: { gt: now },
  listing: { status: "APPROVED", blockedAt: null, archivedAt: null },
  OR: [{ campaign: null }, { campaign: { status: "PLANNED" } }],
});

/** Choices for New campaign. */
export async function campaignOrderOptions(): Promise<Option[]> {
  const rows = await prisma.order.findMany({
    where: startable(new Date()),
    orderBy: { windowStartsAt: "desc" },
    take: 200,
    select: { id: true, leadCount: true, deliveredCount: true, listing: { select: { title: true, customer: CUSTOMER } } },
  });
  return rows.map((o) => ({ value: o.id, label: `${o.listing.title} · ${customerName(o.listing.customer)} · ${o.deliveredCount}/${o.leadCount} leads` }));
}

/**
 * New campaign: the outreach worker starts finding buyers for this paid package now, with these
 * settings. It shows as Planned for a few seconds, until the worker picks it up.
 */
export async function startCampaign(actor: AdminActor, orderId: string, m: MatchInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const o = await tx.order.findFirst({ where: { id: orderId, ...notArchived() }, select: { id: true, status: true, windowStartsAt: true, windowEndsAt: true, listingId: true, listing: { select: { title: true } }, campaign: { select: { id: true, status: true } } } });
    if (!o) throw notFound("We couldn't find that package.");
    if (!(await tx.order.count({ where: { id: o.id, ...startable(now) } }))) {
      if (o.campaign?.status === "RUNNING") throw conflict("This package's campaign is already running.");
      if (o.campaign?.status === "PAUSED") throw conflict("This package's campaign is paused: set it to Running in the list.");
      if (o.campaign?.status === "DONE") throw conflict("This package's campaign has finished.");
      if (o.status !== "ACTIVE") throw conflict("This package isn't paid and running yet.");
      throw conflict("This package's listing isn't live, or its delivery window isn't open.");
    }
    const matchParams = matchJson(m);
    const c = o.campaign
      ? await tx.campaign.update({ where: { id: o.campaign.id }, data: { matchParams }, select: { id: true } })
      : await tx.campaign.create({ data: { orderId: o.id, listingId: o.listingId, matchParams }, select: { id: true } });
    await tx.jobRequest.create({ data: { type: "CAMPAIGN_START", payload: { orderId: o.id, campaignId: c.id, matchParams }, requestedById: actor.id } });
    await audit(tx, { actorId: actor.id, action: "campaign.started", entity: "campaign", entityId: c.id, after: matchParams, summary: `Started a campaign · ${o.listing.title}`, ip: actor.ip });
  });
}

/** Changes how wide a campaign looks; people already picked stay picked. */
export async function editCampaignMatch(actor: AdminActor, id: string, m: MatchInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const c = await tx.campaign.findFirst({ where: { id, ...notArchived() }, select: { status: true, matchParams: true, listing: { select: { title: true } } } });
    if (!c) throw notFound("We couldn't find that campaign.");
    if (c.status === "DONE") throw conflict("This campaign has finished.");
    const before = c.matchParams && typeof c.matchParams === "object" && !Array.isArray(c.matchParams) ? c.matchParams : {};
    const matchParams = { ...before, ...matchJson(m) };
    await tx.campaign.update({ where: { id }, data: { matchParams } });
    await audit(tx, { actorId: actor.id, action: "campaign.updated", entity: "campaign", entityId: id, before, after: matchParams, summary: `Changed who the campaign looks for · ${c.listing.title}`, ip: actor.ip });
  });
}

/** The edit page's values; a finished campaign can't be changed. */
export async function campaignForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.campaign.findFirst({ where: { id, ...notArchived(), status: { not: "DONE" } }, select: { matchParams: true } });
  return r && matchValues(r.matchParams);
}
