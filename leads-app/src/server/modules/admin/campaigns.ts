import "server-only";
import { Prisma, type CampaignStatus, type Channel } from "@prisma/client";
import { listingRef } from "@/features/buyer/format";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDay } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { audit } from "@/server/modules/audit/service";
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
    SELECT t.campaign_id, count(*) FILTER (WHERE m.direction = 'OUT')::int AS sent,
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
        listing: { select: { id: true, title: true, locality: { select: { name: true } }, customer: CUSTOMER } },
        order: { select: { _count: { select: { leads: true } } } },
        _count: { select: { targets: true } },
      },
    }),
    prisma.campaign.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.campaign.count({ where: where(p, t) })),
  ]);
  const msgs = await messageCounts(rows.map((r) => r.id));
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
          status: PILL[r.status],
        },
        // planned and finished campaigns can't be switched
        toggle: r.status === "RUNNING" || r.status === "PAUSED" ? { on: r.status === "RUNNING", confirm: { title: "Pause this campaign?", text: "No more messages go out for this property until you set it to Running again.", label: "Pause" } } : undefined,
      };
    }),
  };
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
    prisma.message.count({ where: { direction: "OUT", ...inCampaign } }),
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
