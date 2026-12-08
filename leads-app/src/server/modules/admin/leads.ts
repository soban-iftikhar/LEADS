import "server-only";
import type { CustomerStage, LeadSource, Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { maskPhone } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";

/** All leads (ADMIN_BUILD 6.6): every buyer delivered to a customer. Each lead is sold once. */

const STAGE: Record<CustomerStage, { label: string; tone: PillTone }> = {
  NEW: { label: "New", tone: "info" },
  CONTACTED: { label: "Contacted", tone: "info" },
  VIEWING: { label: "Viewing", tone: "info" },
  CLOSED_WON: { label: "Won", tone: "ok" },
  CLOSED_LOST: { label: "Lost", tone: "neutral" },
};
const TABS: Record<string, CustomerStage> = { new: "NEW", contacted: "CONTACTED", viewing: "VIEWING", won: "CLOSED_WON", lost: "CLOSED_LOST" };
const SOURCES: Record<string, LeadSource> = { reply: "CAMPAIGN_REPLY", form: "CAMPAIGN_FORM", enquiry: "BUYER_INQUIRY" };

const where = (p: ListParams, tab = p.tab): Prisma.LeadWhereInput => ({
  ...archiveScope(tab),
  ...(TABS[tab] ? { customerStage: TABS[tab] } : {}),
  ...(SOURCES[p.filter] ? { source: SOURCES[p.filter] } : {}),
  ...(p.q
    ? {
        OR: [
          { buyerName: { contains: p.q, mode: "insensitive" } },
          { listing: { title: { contains: p.q, mode: "insensitive" } } },
          { customer: { customer: { displayName: { contains: p.q, mode: "insensitive" } } } },
        ],
      }
    : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.LeadOrderByWithRelationInput> = {
  buyer: (d) => ({ buyerName: { sort: d, nulls: "last" } }),
  property: (d) => ({ listing: { title: d } }),
  customer: (d) => ({ customer: { customer: { displayName: d } } }),
  stage: (d) => ({ customerStage: d }),
};

export async function listLeads(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", ...Object.keys(TABS), "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.lead.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { deliveredAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        buyerName: true,
        customerStage: true,
        archivedAt: true,
        contact: { select: { name: true, phoneEnc: true } },
        listing: { select: { title: true, locality: { select: { name: true } } } },
        customer: { select: { email: true, customer: { select: { displayName: true } } } },
      },
    }),
    prisma.lead.count({ where: where(p) }),
    ...tabs.map((t) => prisma.lead.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.contact.phoneEnc);
      return {
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          buyer: { a: r.buyerName ?? r.contact.name ?? "Buyer", b: phone ? maskPhone(phone) : null },
          property: [r.listing.title, r.listing.locality?.name].filter(Boolean).join(" · "),
          customer: r.customer.customer?.displayName ?? r.customer.email,
          stage: STAGE[r.customerStage],
        },
      };
    }),
  };
}

export async function leadKpis() {
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 5 * 3_600_000);
  const live = notArchived();
  const [thisMonth, fresh, won] = await Promise.all([
    prisma.lead.count({ where: { ...live, deliveredAt: { gte: month } } }),
    prisma.lead.count({ where: { ...live, customerStage: "NEW" } }),
    prisma.lead.count({ where: { ...live, customerStage: "CLOSED_WON" } }),
  ]);
  return { thisMonth, fresh, won };
}
