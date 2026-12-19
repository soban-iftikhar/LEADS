import "server-only";
import type { IconName } from "@/components/ui/icons";
import type { Prisma, ReportStatus } from "@prisma/client";
import { listingRef } from "@/features/buyer/format";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { formatDateTime, formatDay, maskPhone } from "@/lib/format";
import { REPORT_REASONS } from "@/lib/labels";
import { orderFor } from "@/lib/sort";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { spoken } from "@/server/modules/messaging/rules";
import { notifyUser } from "@/server/modules/notifications/service";
import { days, filterWhere, has, oneOf, refSearch, when, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { CUSTOMER, customerHas, customerName, tabCounts } from "./lists";

/** Lead reports (ADMIN_BUILD 6.6): a customer says a lead was wrong. Accepting returns it to the package. */

const PILL: Record<ReportStatus, { label: string; tone: PillTone }> = {
  OPEN: { label: "Open", tone: "info" },
  UPHELD: { label: "Accepted", tone: "ok" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};
const TABS: Record<string, ReportStatus> = { open: "OPEN", upheld: "UPHELD", rejected: "REJECTED" };
const reason = (r: string) => REPORT_REASONS.find((x) => x.value === r)?.label ?? r;

const FILTERS: FilterMap<Prisma.LeadReportWhereInput> = {
  reason: (v) => when(oneOf(v, REPORT_REASONS.map((r) => r.value)), (r) => ({ reason: r })),
  city: (v) => ({ lead: { listing: { region: { slug: v } } } }),
  customer: (v) => when(oneOf(v, ["OWNER", "AGENT", "AGENCY"]), (kind) => ({ lead: { customer: { kind } } })),
  delivered: (v) => when(days(v), (deliveredAt) => ({ lead: { deliveredAt } })),
  decided: (v) => when(days(v), (decidedAt) => ({ decidedAt })),
};

const where = (p: ListParams, tab = p.tab): Prisma.LeadReportWhereInput => ({
  AND: [
    archiveScope(tab),
    TABS[tab] ? { status: TABS[tab] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ lead: { buyerName: has(p.q) } }, { lead: { customer: customerHas(p.q) } }, { details: has(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.LeadReportOrderByWithRelationInput> = {
  buyer: (d) => ({ lead: { buyerName: d } }),
  customer: (d) => ({ lead: { customer: { customer: { displayName: d } } } }),
  reason: (d) => ({ reason: d }),
  delivered: (d) => ({ lead: { deliveredAt: d } }),
  decided: (d) => ({ decidedAt: { sort: d, nulls: "last" } }),
  status: (d) => ({ status: d }),
};

export async function listReports(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.leadReport.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { status: "asc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        reason: true,
        details: true,
        status: true,
        decidedAt: true,
        decisionNote: true,
        archivedAt: true,
        leadId: true,
        lead: { select: { buyerName: true, deliveredAt: true, contact: { select: { name: true, phoneEnc: true } }, listing: { select: { id: true, title: true } }, customer: CUSTOMER } },
      },
    }),
    prisma.leadReport.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.leadReport.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.lead.contact.phoneEnc);
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("RP", r.id),
          lead: shortRef("LD", r.leadId),
          buyer: r.lead.buyerName ?? r.lead.contact.name ?? "No name given",
          phone: phone ? maskPhone(phone) : null,
          customer: customerName(r.lead.customer),
          property: r.lead.listing.title,
          listing: listingRef(r.lead.listing.id),
          reason: reason(r.reason),
          details: r.details,
          delivered: formatDay(r.lead.deliveredAt),
          decided: formatDay(r.decidedAt),
          note: r.decisionNote,
          status: PILL[r.status],
        },
        action: r.status === "OPEN" ? {} : null,
        moves: REPORT_MOVES[r.status],
      };
    }),
  };
}

const REASON_ICON: Record<string, IconName> = { WRONG_NUMBER: "phone", NEVER_REPLIED: "chat", NOT_BUYING: "x", IS_AGENT: "user", DUPLICATE: "layers", OTHER: "dots" };

export async function reportStats(): Promise<StatSet> {
  const live = notArchived();
  const [reasons, open, upheld, rejected] = await Promise.all([
    prisma.leadReport.groupBy({ by: ["reason"], where: live, _count: true }),
    ...(["OPEN", "UPHELD", "REJECTED"] as const).map((status) => prisma.leadReport.count({ where: { ...live, status } })),
  ]);
  return {
    total: { label: "Total reports", value: reasons.reduce((n, r) => n + r._count, 0), icon: "flag" },
    types: REPORT_REASONS.map((r) => ({ label: r.label, value: reasons.find((x) => x.reason === r.value)?._count ?? 0, icon: REASON_ICON[r.value] ?? "tag" })),
    ends: [
      { label: "Open", value: open!, icon: "clock", tone: "info" },
      { label: "Decided", value: upheld! + rejected!, icon: "check", tone: "ok" },
    ],
    more: [
      { label: "Accepted", value: upheld!, icon: "check", tone: "ok" },
      { label: "Rejected", value: rejected!, icon: "x" },
    ],
  };
}

/** The buyer's own words, so staff can judge the report. */
export async function reportDetails(id: string): Promise<RecordDetails> {
  const r = await prisma.leadReport.findUnique({ where: { id }, select: { details: true, lead: { select: { source: true, contactId: true, listingId: true, note: true } } } });
  if (!r) throw notFound("We couldn't find that report.");
  const messages = await prisma.message.findMany({
    where: { contactId: r.lead.contactId, campaignTarget: { campaign: { listingId: r.lead.listingId } }, ...spoken },
    orderBy: { createdAt: "asc" },
    take: 30,
    select: { direction: true, body: true, createdAt: true },
  });
  return {
    body: {
      label: "WhatsApp conversation",
      text: messages.length ? messages.map((m) => `${m.direction === "IN" ? "Buyer" : "LEADS"} (${formatDateTime(m.createdAt.toISOString())}): ${m.body}`).join("\n\n") : "No WhatsApp messages with this buyer.",
    },
  };
}

const ACCEPT: StatusMove = { value: "UPHELD", label: "Accepted", text: "The lead stops counting toward the package, so the customer gets another one. They are told." };
/** A rejected report can still be accepted when the customer turns out to be right; an accepted one stays. */
const REPORT_MOVES: Partial<Record<ReportStatus, StatusMove[]>> = {
  OPEN: [ACCEPT, { value: "REJECTED", label: "Rejected", text: "The lead stays in the package. The customer is told.", ask: "Why is it rejected?" }],
  REJECTED: [ACCEPT],
};

/** The status dropdown of the reports list. */
export async function setReportState(actor: AdminActor, id: string, to: string, note: string): Promise<string> {
  const r = await prisma.leadReport.findFirst({ where: { id, ...notArchived() }, select: { status: true } });
  if (!r) throw notFound("We couldn't find that report.");
  const move = REPORT_MOVES[r.status]?.find((m) => m.value === to);
  if (!move) throw conflict("This report can't be set to that from where it is now.");
  if (move.ask && note.length < 3) throw badInput({ note: "Write a short reason" });
  const buyer = await decideReport(actor, id, to === "UPHELD", note, r.status);
  return to === "UPHELD" ? `Report accepted · ${buyer} no longer counts` : `Report rejected · ${buyer} stays in the package`;
}

/** Accepting: the lead stops counting toward the order, so the customer gets another one. Rejecting: the lead stays theirs. */
export async function decideReport(actor: AdminActor, id: string, accept: boolean, note: string, from: ReportStatus = "OPEN"): Promise<string> {
  return prisma.$transaction(async (tx) => {
    // only from the status it was seen in: two people deciding at once is one decision
    const { count } = await tx.leadReport.updateMany({ where: { id, status: from, ...notArchived() }, data: { status: accept ? "UPHELD" : "REJECTED", decidedById: actor.id, decidedAt: new Date(), decisionNote: note || null } });
    if (!count) throw conflict("That report was already decided.");
    const { leadId, lead } = await tx.leadReport.findUniqueOrThrow({ where: { id }, select: { leadId: true, lead: { select: { buyerName: true, customerId: true, orderId: true, countsTowardOrder: true } } } });
    await tx.lead.update({ where: { id: leadId }, data: accept ? { status: "REPORT_UPHELD", countsTowardOrder: false } : { status: "REPORT_REJECTED" } });
    if (accept && lead.orderId && lead.countsTowardOrder) {
      await tx.order.update({ where: { id: lead.orderId }, data: { deliveredCount: { decrement: 1 } } });
      await returnLeadToPackage(tx, lead.orderId, actor.id);
    }
    await tx.leadEvent.create({ data: { leadId, kind: "REPORT_DECIDED", data: { upheld: accept } } });
    const buyerName = lead.buyerName ?? "A buyer";
    await notifyUser(tx, lead.customerId, "REPORT_DECIDED", { leadId, buyerName, upheld: accept });
    await audit(tx, { actorId: actor.id, action: accept ? "report.upheld" : "report.rejected", entity: "leadReport", entityId: id, after: { note: note || null }, summary: accept ? `Accepted a report · ${buyerName} returned to the package` : `Rejected a report about ${buyerName}`, ip: actor.ip });
    return buyerName;
  });
}

/**
 * A package that ended full owes one lead again. While its window is open it reopens and its
 * campaign carries on; after the window that lead is paid back with the rest (DR-11).
 */
export async function returnLeadToPackage(tx: Prisma.TransactionClient, orderId: string, actorId: string): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, windowEndsAt: true, pricePerLeadPkr: true, campaign: { select: { id: true, status: true } }, cashback: { select: { status: true } } } });
  if (o.status !== "COMPLETED" && o.status !== "EXPIRED") return; // still running: its campaign simply finds one more
  if (o.windowEndsAt && o.windowEndsAt > new Date()) {
    await tx.order.update({ where: { id: orderId }, data: { status: "ACTIVE" } });
    if (o.campaign?.status === "DONE") {
      await tx.campaign.update({ where: { id: o.campaign.id }, data: { status: "RUNNING", endedAt: null } });
      await tx.jobRequest.create({ data: { type: "CAMPAIGN_START", payload: { orderId, campaignId: o.campaign.id }, requestedById: actorId } });
    }
    return;
  }
  if (!o.cashback) await tx.cashback.create({ data: { orderId, undeliveredCount: 1, amountPkr: o.pricePerLeadPkr } });
  else if (o.cashback.status === "PENDING") await tx.cashback.update({ where: { orderId }, data: { undeliveredCount: { increment: 1 }, amountPkr: { increment: o.pricePerLeadPkr } } });
}

/** For the numbers per filter. */
export const countReports = (p: ListParams) => prisma.leadReport.count({ where: where(p) });
