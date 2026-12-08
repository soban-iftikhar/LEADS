import "server-only";
import { Prisma, type CampaignStatus, type Channel } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/** Campaigns (ADMIN_BUILD 6.5): one per paid order, finding buyers for its listing. */

const PILL: Record<CampaignStatus, { label: string; tone: PillTone }> = {
  PLANNED: { label: "Planned", tone: "info" },
  RUNNING: { label: "Running", tone: "ok" },
  PAUSED: { label: "Paused", tone: "warn" },
  DONE: { label: "Finished", tone: "neutral" },
};
const CHANNEL: Record<Channel, string> = { WA_API: "API", WA_LINK: "Link" };
const TABS: Record<string, CampaignStatus> = { running: "RUNNING", paused: "PAUSED", planned: "PLANNED", finished: "DONE" };

const where = (p: ListParams, tab = p.tab): Prisma.CampaignWhereInput => ({
  ...archiveScope(tab),
  ...(TABS[tab] ? { status: TABS[tab] } : {}),
  ...(p.filter === "api" || p.filter === "link" ? { targets: { some: { messages: { some: { channel: p.filter === "api" ? "WA_API" : "WA_LINK" } } } } } : {}),
  ...(p.q
    ? { OR: [{ listing: { title: { contains: p.q, mode: "insensitive" } } }, { listing: { customer: { customer: { displayName: { contains: p.q, mode: "insensitive" } } } } }] }
    : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.CampaignOrderByWithRelationInput> = {
  listing: (d) => ({ listing: { title: d } }),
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
  const tabs = ["all", ...Object.keys(TABS), "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.campaign.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { startedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        status: true,
        archivedAt: true,
        listing: { select: { title: true, customer: { select: { email: true, customer: { select: { displayName: true } } } } } },
        order: { select: { _count: { select: { leads: true } } } },
      },
    }),
    prisma.campaign.count({ where: where(p) }),
    ...tabs.map((t) => prisma.campaign.count({ where: where(p, t) })),
  ]);
  const msgs = await messageCounts(rows.map((r) => r.id));
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map((r): Row => {
      const m = msgs.get(r.id);
      const toggle = r.status === "RUNNING" ? "Pause" : r.status === "PAUSED" ? "Resume" : null;
      return {
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          listing: { a: r.listing.title, b: r.listing.customer.customer?.displayName ?? r.listing.customer.email },
          channel: m?.channel ? { label: CHANNEL[m.channel], tone: m.channel === "WA_API" ? "ok" : "neutral" } : null,
          sent: m?.sent ?? 0,
          replies: m?.replies ?? 0,
          leads: r.order._count.leads,
          status: PILL[r.status],
        },
        action: toggle ? { label: toggle } : null,
      };
    }),
  };
}

export async function campaignKpis() {
  const live = notArchived();
  const [running, sent, leads] = await Promise.all([
    prisma.campaign.count({ where: { ...live, status: "RUNNING" } }),
    prisma.message.count({ where: { direction: "OUT", campaignTargetId: { not: null } } }),
    prisma.lead.count({ where: { ...live, source: { in: ["CAMPAIGN_REPLY", "CAMPAIGN_FORM"] } } }),
  ]);
  return { running, sent, leads };
}

/** Pause a running campaign or resume a paused one; the worker is told through a job. */
export async function toggleCampaigns(actor: AdminActor, ids: string[]): Promise<{ paused: number; resumed: number }> {
  const rows = await prisma.campaign.findMany({ where: { id: { in: ids }, ...notArchived(), status: { in: ["RUNNING", "PAUSED"] } }, select: { id: true, status: true, orderId: true, listing: { select: { title: true } } } });
  let paused = 0;
  let resumed = 0;
  await prisma.$transaction(async (tx) => {
    for (const c of rows) {
      const pause = c.status === "RUNNING";
      await tx.campaign.update({ where: { id: c.id }, data: { status: pause ? "PAUSED" : "RUNNING" } });
      await tx.jobRequest.create({ data: { type: pause ? "CAMPAIGN_PAUSE" : "CAMPAIGN_START", payload: { campaignId: c.id, orderId: c.orderId }, requestedById: actor.id } });
      await audit(tx, { actorId: actor.id, action: pause ? "campaign.paused" : "campaign.resumed", entity: "campaign", entityId: c.id, before: { status: c.status }, summary: `${pause ? "Paused" : "Resumed"} campaign · ${c.listing.title}`, ip: actor.ip });
      if (pause) paused++;
      else resumed++;
    }
  });
  return { paused, resumed };
}
