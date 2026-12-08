import "server-only";
import type { Prisma, ReportStatus } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { REPORT_REASONS } from "@/lib/labels";
import { formatRelative } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { audit } from "@/server/modules/audit/service";
import { notifyUser } from "@/server/modules/notifications/service";
import type { AdminActor } from "./guard";

/** Lead reports (ADMIN_BUILD 6.6): a customer says a lead was wrong. Uphold returns it to the package. */

const PILL: Record<ReportStatus, { label: string; tone: PillTone }> = {
  OPEN: { label: "Open", tone: "info" },
  UPHELD: { label: "Upheld", tone: "ok" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};
const TABS: Record<string, ReportStatus> = { open: "OPEN", upheld: "UPHELD", rejected: "REJECTED" };
const reason = (r: string) => REPORT_REASONS.find((x) => x.value === r)?.label ?? r;

const where = (p: ListParams, tab = p.tab): Prisma.LeadReportWhereInput => ({
  ...archiveScope(tab),
  ...(TABS[tab] ? { status: TABS[tab] } : {}),
  ...(p.filter !== "all" ? { reason: p.filter.toUpperCase() } : {}),
  ...(p.q ? { OR: [{ lead: { buyerName: { contains: p.q, mode: "insensitive" } } }, { lead: { customer: { customer: { displayName: { contains: p.q, mode: "insensitive" } } } } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.LeadReportOrderByWithRelationInput> = {
  buyer: (d) => ({ lead: { buyerName: d } }),
  age: (d) => ({ lead: { deliveredAt: d === "asc" ? "desc" : "asc" } }),
  status: (d) => ({ status: d }),
};

export async function listReports(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", ...Object.keys(TABS), "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.leadReport.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { status: "asc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        reason: true,
        details: true,
        status: true,
        archivedAt: true,
        lead: { select: { buyerName: true, deliveredAt: true, customer: { select: { email: true, customer: { select: { displayName: true } } } } } },
      },
    }),
    prisma.leadReport.count({ where: where(p) }),
    ...tabs.map((t) => prisma.leadReport.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          buyer: { a: r.lead.buyerName ?? "Buyer", b: r.lead.customer.customer?.displayName ?? r.lead.customer.email },
          reason: r.details ? `${reason(r.reason)} · ${r.details}` : reason(r.reason),
          age: formatRelative(r.lead.deliveredAt.toISOString()),
          status: PILL[r.status],
        },
        action: r.status === "OPEN" ? { label: "Uphold" } : null,
      }),
    ),
  };
}

/** Uphold: the lead stops counting toward the order, so the customer gets another one. */
export async function upholdReports(actor: AdminActor, ids: string[]): Promise<number> {
  const open = await prisma.leadReport.findMany({
    where: { id: { in: ids }, status: "OPEN", ...notArchived() },
    select: { id: true, leadId: true, lead: { select: { buyerName: true, customerId: true, orderId: true, countsTowardOrder: true } } },
  });
  await prisma.$transaction(async (tx) => {
    for (const r of open) {
      await tx.leadReport.update({ where: { id: r.id }, data: { status: "UPHELD", decidedById: actor.id, decidedAt: new Date() } });
      await tx.lead.update({ where: { id: r.leadId }, data: { status: "REPORT_UPHELD", countsTowardOrder: false } });
      if (r.lead.orderId && r.lead.countsTowardOrder) await tx.order.update({ where: { id: r.lead.orderId }, data: { deliveredCount: { decrement: 1 } } });
      await tx.leadEvent.create({ data: { leadId: r.leadId, kind: "REPORT_DECIDED", data: { upheld: true } } });
      const buyerName = r.lead.buyerName ?? "A buyer";
      await notifyUser(tx, r.lead.customerId, "REPORT_DECIDED", { leadId: r.leadId, buyerName, upheld: true });
      await audit(tx, { actorId: actor.id, action: "report.upheld", entity: "leadReport", entityId: r.id, summary: `Upheld a report · ${buyerName} returned to the package`, ip: actor.ip });
    }
  });
  return open.length;
}
