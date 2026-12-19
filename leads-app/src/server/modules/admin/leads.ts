import "server-only";
import type { CustomerStage, LeadSource, LeadStatus, Prisma } from "@prisma/client";
import { listingRef } from "@/features/buyer/format";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { formatBudget, formatDateTime, formatDay, maskPhone } from "@/lib/format";
import { LEAD_SOURCE } from "@/lib/labels";
import { orderFor } from "@/lib/sort";
import { normalizePhone, protectPhone, revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { notifyUser } from "@/server/modules/notifications/service";
import { days, filterWhere, has, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { CUSTOMER, customerHas, customerName, onOff, startOfMonth, tabCounts, weekAgo } from "./lists";

/** All leads (ADMIN_BUILD 6.6): every buyer delivered to a customer. Each lead is sold once. */

const STAGE: Record<CustomerStage, { label: string; tone: PillTone }> = {
  NEW: { label: "New", tone: "info" },
  CONTACTED: { label: "Contacted", tone: "info" },
  VIEWING: { label: "Viewing", tone: "info" },
  CLOSED_WON: { label: "Won", tone: "ok" },
  CLOSED_LOST: { label: "Lost", tone: "neutral" },
};
const REPORT: Record<LeadStatus, { label: string; tone: PillTone }> = {
  DELIVERED: { label: "Delivered", tone: "ok" },
  REPORTED: { label: "Reported", tone: "warn" },
  REPORT_UPHELD: { label: "Taken back", tone: "neutral" },
  REPORT_REJECTED: { label: "Report rejected", tone: "neutral" },
};
const STAGE_MOVES: StatusMove[] = Object.entries(STAGE).map(([value, { label }]) => ({ value, label }));
const TABS: Record<string, CustomerStage> = { new: "NEW", contacted: "CONTACTED", viewing: "VIEWING", won: "CLOSED_WON", lost: "CLOSED_LOST" };
const SOURCES: Record<string, LeadSource> = { reply: "CAMPAIGN_REPLY", form: "CAMPAIGN_FORM", enquiry: "BUYER_INQUIRY" };
const DELIVERY: Record<string, LeadStatus> = { delivered: "DELIVERED", reported: "REPORTED", upheld: "REPORT_UPHELD", rejected: "REPORT_REJECTED" };
const pick = <T,>(map: Record<string, T>, v: string): T | null => (Object.hasOwn(map, v) ? map[v]! : null);

const FILTERS: FilterMap<Prisma.LeadWhereInput> = {
  source: (v) => when(pick(SOURCES, v), (source) => ({ source })),
  city: (v) => ({ listing: { region: { slug: v } } }),
  area: (v) => ({ listing: { locality: { slug: v } } }),
  delivery: (v) => when(pick(DELIVERY, v), (status) => ({ status })),
  received: (v) => when(days(v), (deliveredAt) => ({ deliveredAt })),
  followUp: (v) => when(days(v), (followUpAt) => ({ followUpAt })),
  counts: (v) => yesNo<Prisma.LeadWhereInput>(v, { countsTowardOrder: true }, { countsTowardOrder: false }),
};

const where = (p: ListParams, tab = p.tab): Prisma.LeadWhereInput => ({
  AND: [
    archiveScope(tab),
    TABS[tab] ? { customerStage: TABS[tab] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ buyerName: has(p.q) }, { contact: { name: has(p.q) } }, { listing: { title: has(p.q) } }, { customer: customerHas(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.LeadOrderByWithRelationInput> = {
  buyer: (d) => ({ buyerName: { sort: d, nulls: "last" } }),
  property: (d) => ({ listing: { title: d } }),
  area: (d) => ({ listing: { locality: { name: d } } }),
  customer: (d) => ({ customer: { customer: { displayName: d } } }),
  received: (d) => ({ deliveredAt: d }),
  followUp: (d) => ({ followUpAt: { sort: d, nulls: "last" } }),
  stage: (d) => ({ customerStage: d }),
};

export async function listLeads(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.lead.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { deliveredAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        buyerName: true,
        customerStage: true,
        status: true,
        source: true,
        budgetMinPkr: true,
        budgetMaxPkr: true,
        timeline: true,
        note: true,
        deliveredAt: true,
        followUpAt: true,
        archivedAt: true,
        contact: { select: { name: true, phoneEnc: true } },
        listing: { select: { id: true, title: true, locality: { select: { name: true } }, region: { select: { name: true } } } },
        customer: CUSTOMER,
        order: { select: { packagePlan: { select: { name: true } } } },
      },
    }),
    prisma.lead.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.lead.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.contact.phoneEnc);
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("LD", r.id),
          buyer: r.buyerName ?? r.contact.name ?? "No name given",
          phone: phone ? maskPhone(phone) : null,
          property: r.listing.title,
          listing: listingRef(r.listing.id),
          area: r.listing.locality?.name ?? null,
          city: r.listing.region.name,
          customer: customerName(r.customer),
          source: LEAD_SOURCE[r.source],
          budget: r.budgetMinPkr || r.budgetMaxPkr ? formatBudget(r.budgetMinPkr?.toString() ?? null, r.budgetMaxPkr?.toString() ?? null) : null,
          timeline: r.timeline,
          plan: r.order?.packagePlan.name ?? null,
          received: formatDay(r.deliveredAt),
          followUp: formatDay(r.followUpAt),
          delivery: REPORT[r.status],
          stage: STAGE[r.customerStage],
        },
        moves: STAGE_MOVES.filter((m) => m.value !== r.customerStage),
        values: { buyerName: r.buyerName ?? r.contact.name ?? "", stage: r.customerStage, timeline: r.timeline ?? "", note: r.note ?? "" },
      };
    }),
  };
}

export async function leadStats(): Promise<StatSet> {
  const n = (w: Prisma.LeadWhereInput) => prisma.lead.count({ where: { ...notArchived(), ...w } });
  const [all, fresh, contacted, viewing, won, lost, counted, month, week] = await Promise.all([
    n({}),
    n({ customerStage: "NEW" }),
    n({ customerStage: "CONTACTED" }),
    n({ customerStage: "VIEWING" }),
    n({ customerStage: "CLOSED_WON" }),
    n({ customerStage: "CLOSED_LOST" }),
    n({ countsTowardOrder: true }),
    n({ deliveredAt: { gte: startOfMonth() } }),
    n({ deliveredAt: { gte: weekAgo() } }),
  ]);
  return {
    total: { label: "Total leads", value: all, icon: "tray" },
    types: [
      { label: "New", value: fresh, icon: "spark", tone: "info" },
      { label: "Contacted", value: contacted, icon: "phone" },
      { label: "Viewing", value: viewing, icon: "eye", tone: "acc" },
      { label: "Won", value: won, icon: "star", tone: "ok" },
      { label: "Lost", value: lost, icon: "x" },
    ],
    ends: onOff(counted, all - counted, "Counted in package", "Not counted"),
    more: [
      { label: "This month", value: month, icon: "cal" },
      { label: "Last 7 days", value: week, icon: "clock" },
    ],
  };
}

export async function leadDetails(id: string): Promise<RecordDetails> {
  const l = await prisma.lead.findUnique({ where: { id }, select: { note: true, countsTowardOrder: true, followUpAt: true, report: { select: { details: true } } } });
  if (!l) throw notFound("We couldn't find that lead.");
  const lines: [string, string | null][] = [
    ["Counts toward the package", l.countsTowardOrder ? "Yes" : "No"],
    ["Next follow-up", l.followUpAt ? formatDateTime(l.followUpAt.toISOString()) : null],
    ["Customer's report", l.report?.details ?? null],
  ];
  return { lines: lines.filter((x): x is [string, string] => !!x[1]).map(([label, value]) => ({ label, value })), body: l.note ? { label: "Note", text: l.note } : undefined };
}

export type LeadEdit = { id: string; buyerName: string; stage: CustomerStage; budgetMin?: number | null; budgetMax?: number | null; timeline?: string; note?: string; /** A day ("2026-12-24"), empty for none. */ followUpOn?: string };

export async function editLead(actor: AdminActor, input: LeadEdit): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const l = await tx.lead.findUnique({ where: { id: input.id }, select: { buyerName: true, customerStage: true, followUpAt: true } });
    if (!l) throw notFound("We couldn't find that lead.");
    await tx.lead.update({ where: { id: input.id }, data: { buyerName: input.buyerName, customerStage: input.stage, ...budget(input), timeline: input.timeline || null, note: input.note || null, ...followUp(l.followUpAt, input.followUpOn) } });
    if (l.customerStage !== input.stage) await tx.leadEvent.create({ data: { leadId: input.id, kind: "STAGE_CHANGED", data: { from: l.customerStage, to: input.stage, byStaff: true } } });
    await audit(tx, { actorId: actor.id, action: "lead.updated", entity: "lead", entityId: input.id, before: { buyerName: l.buyerName, customerStage: l.customerStage }, after: { buyerName: input.buyerName, customerStage: input.stage }, summary: `Edited lead ${input.buyerName}`, ip: actor.ip });
  });
}

/** Morning of the day in Karachi; the time the customer chose stays when the day didn't change. */
function followUp(now: Date | null, day: string | undefined): Prisma.LeadUpdateInput {
  if (day === undefined || day === dayOf(now)) return {};
  return day ? { followUpAt: new Date(`${day}T10:00:00+05:00`), followUpKind: "CALL" } : { followUpAt: null, followUpKind: null };
}
const dayOf = (d: Date | null) => (d ? new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 10) : "");

/** The customer's own stage, set by our team (they phoned us). */
export async function setLeadStage(actor: AdminActor, id: string, to: string): Promise<string> {
  if (!Object.hasOwn(STAGE, to)) throw conflict("A lead has no such stage.");
  const stage = to as CustomerStage;
  return prisma.$transaction(async (tx) => {
    const l = await tx.lead.findFirst({ where: { id, ...notArchived() }, select: { buyerName: true, customerStage: true } });
    if (!l) throw notFound("We couldn't find that lead.");
    const said = `${l.buyerName ?? "Lead"} set to ${STAGE[stage].label}`;
    if (l.customerStage === stage) return said;
    await tx.lead.update({ where: { id }, data: { customerStage: stage } });
    await tx.leadEvent.create({ data: { leadId: id, kind: "STAGE_CHANGED", data: { from: l.customerStage, to: stage, byStaff: true } } });
    await audit(tx, { actorId: actor.id, action: "lead.updated", entity: "lead", entityId: id, before: { customerStage: l.customerStage }, after: { customerStage: stage }, summary: said, ip: actor.ip });
    return said;
  });
}

export type NewLead = { listingId: string; buyerName: string; phone: string; stage: CustomerStage; budgetMin?: number | null; budgetMax?: number | null; timeline?: string; note?: string };

const budget = (i: { budgetMin?: number | null; budgetMax?: number | null }) => ({ budgetMinPkr: i.budgetMin == null ? null : BigInt(i.budgetMin), budgetMaxPkr: i.budgetMax == null ? null : BigInt(i.budgetMax) });

/**
 * A lead our team adds by hand: a buyer who asked us about a live listing by phone or in person.
 * Like any lead (DR-10) it is one buyer and one listing, once; it counts toward the listing's
 * running package while that still owes leads, and the customer is told at once.
 */
export async function addLead(actor: AdminActor, input: NewLead): Promise<string> {
  const local = normalizePhone(input.phone);
  if (!local) throw badInput({ phone: "Enter a Pakistani mobile number, like 0300 1234567" });
  const { phoneHash, phoneEnc } = protectPhone(local);
  return prisma.$transaction(async (tx) => {
    const l = await tx.listing.findFirst({
      where: { id: input.listingId, status: "APPROVED", blockedAt: null, archivedAt: null },
      select: { id: true, title: true, customerId: true, locality: { select: { name: true } }, customer: { select: { status: true, phoneHash: true } } },
    });
    if (!l) throw badInput({ listingId: "Pick a live listing" });
    if (l.customer.status !== "ACTIVE") throw conflict("This customer's account isn't active, so leads are on hold.");
    if (l.customer.phoneHash === phoneHash) throw badInput({ phone: "That's the seller's own number" });
    // the number's one contact row (DR-25); a lead's number is kept past the 60-day purge
    const contact = await tx.contact.upsert({
      where: { phoneHash },
      create: { phoneHash, phoneEnc, name: input.buyerName, firstSource: "INQUIRY" },
      update: { purgeAt: null },
      select: { id: true, name: true, phoneEnc: true },
    });
    if (!contact.phoneEnc || !contact.name) await tx.contact.update({ where: { id: contact.id }, data: { phoneEnc: contact.phoneEnc ?? phoneEnc, name: contact.name ?? input.buyerName } });
    if (await tx.lead.findUnique({ where: { contactId_listingId: { contactId: contact.id, listingId: l.id } }, select: { id: true } })) throw conflict("This buyer is already a lead for this listing.", { phone: "Already a lead for this listing" });
    const order = await tx.order.findFirst({ where: { listingId: l.id, status: "ACTIVE" }, orderBy: { windowEndsAt: "asc" }, select: { id: true, leadCount: true, deliveredCount: true } });
    const counts = !!order && order.deliveredCount < order.leadCount;
    const lead = await tx.lead.create({
      data: { contactId: contact.id, listingId: l.id, customerId: l.customerId, orderId: order?.id ?? null, source: "BUYER_INQUIRY", countsTowardOrder: counts, buyerName: input.buyerName, customerStage: input.stage, ...budget(input), timeline: input.timeline || null, note: input.note || null },
      select: { id: true },
    });
    // a full package is closed by the outreach worker on its next round
    if (counts && order) await tx.order.update({ where: { id: order.id }, data: { deliveredCount: { increment: 1 } } });
    await notifyUser(tx, l.customerId, "LEAD_DELIVERED", { leadId: lead.id, buyerName: input.buyerName, listingTitle: l.title, localityName: l.locality?.name ?? "", said: null });
    await audit(tx, { actorId: actor.id, action: "lead.created", entity: "lead", entityId: lead.id, after: { listingId: l.id, orderId: order?.id ?? null, countsTowardOrder: counts }, summary: `Added ${input.buyerName} as a lead for ${l.title}`, ip: actor.ip });
    return lead.id;
  });
}

/** For the numbers per filter. */
export const countLeads = (p: ListParams) => prisma.lead.count({ where: where(p) });

/** The edit page's values. */
export async function leadForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.lead.findFirst({ where: { id, ...notArchived() }, select: { buyerName: true, customerStage: true, budgetMinPkr: true, budgetMaxPkr: true, timeline: true, note: true, followUpAt: true, contact: { select: { name: true } } } });
  return (
    r && {
      buyerName: r.buyerName ?? r.contact.name ?? "",
      stage: r.customerStage,
      budgetMin: r.budgetMinPkr?.toString() ?? "",
      budgetMax: r.budgetMaxPkr?.toString() ?? "",
      timeline: r.timeline ?? "",
      followUpOn: dayOf(r.followUpAt),
      note: r.note ?? "",
    }
  );
}
