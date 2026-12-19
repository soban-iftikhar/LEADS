import "server-only";
import type { Prisma } from "@prisma/client";
import { listingRef, slotText } from "@/features/buyer/format";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDateTime, formatDay, maskPhone } from "@/lib/format";
import { byLabel } from "@/lib/options";
import { orderFor } from "@/lib/sort";
import { normalizePhone, protectPhone, revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { badInput, conflict, isUniqueViolation, notFound } from "@/server/http/errors";
import { eraseAccount } from "@/server/modules/account/service";
import { audit } from "@/server/modules/audit/service";
import { unusableHash } from "@/server/modules/auth/service";
import { placeholderEmail } from "@/server/modules/buyer/account";
import { today } from "@/server/modules/visits/service";
import { days, filterWhere, has, oneOf, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { CUSTOMER, customerHas, customerName, onOff, startOfMonth, tabCounts, weekAgo, yesNoPill } from "./lists";
import { setSuspended } from "./service";

/** Buyers module: accounts from leads.pk, the visits they ask for, and contact-page messages. */

const kept = (lines: [string, string | null | undefined][]) => lines.filter((l): l is [string, string] => !!l[1]).map(([label, value]) => ({ label, value }));

// ---------------------------------------------------------------- accounts

// a number that never entered its code is not a buyer yet
const isBuyer = { kind: "BUYER", phoneVerifiedAt: { not: null }, status: { not: "DELETED" } } satisfies Prisma.UserWhereInput;

const some = <T extends "savedListings" | "visitRequests" | "buyerContacts">(rel: T) => (v: string) => yesNo<Prisma.UserWhereInput>(v, { [rel]: { some: {} } }, { [rel]: { none: {} } });
const BUYER_FILTERS: FilterMap<Prisma.UserWhereInput> = {
  saved: some("savedListings"),
  visits: some("visitRequests"),
  contacted: some("buyerContacts"),
  joined: (v) => when(days(v), (createdAt) => ({ createdAt })),
  login: (v) => when(days(v), (lastLoginAt) => ({ lastLoginAt })),
};

const buyerWhere = (p: ListParams, tab = p.tab): Prisma.UserWhereInput => ({
  AND: [isBuyer, tab === "active" ? { status: "ACTIVE" } : tab === "disabled" ? { status: "SUSPENDED" } : {}, ...filterWhere(p, BUYER_FILTERS), p.q ? { OR: [{ fullName: has(p.q) }, ...refSearch(p.q)] } : {}],
});
const BUYER_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  name: (d) => ({ fullName: d }),
  saved: (d) => ({ savedListings: { _count: d } }),
  visits: (d) => ({ visitRequests: { _count: d } }),
  contacted: (d) => ({ buyerContacts: { _count: d } }),
  joined: (d) => ({ createdAt: d }),
  last: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
  status: (d) => ({ status: d }),
};

export async function listBuyers(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.user.findMany({
      where: buyerWhere(p),
      orderBy: orderFor(p.sort, BUYER_SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: { id: true, fullName: true, phoneEnc: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { savedListings: true, visitRequests: true, buyerContacts: true } } },
    }),
    prisma.user.count({ where: buyerWhere(p) }),
    tabCounts(["all", "active", "disabled"], (t) => prisma.user.count({ where: buyerWhere(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((u): Row => {
      const phone = revealPhone(u.phoneEnc);
      const name = u.fullName || "No name given";
      const off = u.status === "SUSPENDED";
      return {
        id: u.id,
        cells: {
          id: shortRef("BY", u.id),
          name,
          phone: phone ? maskPhone(phone) : null,
          saved: u._count.savedListings,
          contacted: u._count.buyerContacts,
          visits: u._count.visitRequests,
          joined: formatDay(u.createdAt),
          last: formatDay(u.lastLoginAt) ?? "Never",
          status: off ? { label: "Blocked", tone: "warn" } : { label: "Active", tone: "ok" },
        },
        toggle: { on: !off, confirm: { title: `Block ${name}?`, text: "They are signed out and can't contact sellers or book visits until you set them to Active again.", label: "Block" } },
        values: { name: u.fullName },
      };
    }),
  };
}

export async function buyerStats(): Promise<StatSet> {
  const n = (w: Prisma.UserWhereInput) => prisma.user.count({ where: { AND: [isBuyer, w] } });
  const [all, confirmed, active, blocked, month, saved, visits, contacted, week] = await Promise.all([
    n({}),
    n({ emailVerifiedAt: { not: null } }),
    n({ status: "ACTIVE" }),
    n({ status: "SUSPENDED" }),
    n({ createdAt: { gte: startOfMonth() } }),
    n({ savedListings: { some: {} } }),
    n({ visitRequests: { some: {} } }),
    n({ buyerContacts: { some: {} } }),
    n({ lastLoginAt: { gte: weekAgo() } }),
  ]);
  return {
    total: { label: "Total buyers", value: all, icon: "people" },
    types: [
      { label: "Email confirmed", value: confirmed, icon: "mail", tone: "acc" },
      { label: "Email not confirmed", value: all - confirmed, icon: "mail" },
    ],
    ends: onOff(active, blocked),
    more: [
      { label: "Joined this month", value: month, icon: "cal" },
      { label: "Asked for a visit", value: visits, icon: "pin", tone: "info" },
      { label: "Contacted a seller", value: contacted, icon: "phone", tone: "acc" },
      { label: "Saved a property", value: saved, icon: "heart" },
      { label: "Logged in this week", value: week, icon: "key" },
    ],
  };
}

/** What they saved and asked about lately. */
export async function buyerDetails(id: string): Promise<RecordDetails> {
  const u = await prisma.user.findFirst({
    where: { id, ...isBuyer },
    select: {
      suspendedReason: true,
      savedListings: { take: 10, orderBy: { createdAt: "desc" }, select: { listing: { select: { title: true, locality: { select: { name: true } } } } } },
      visitRequests: { take: 10, orderBy: { createdAt: "desc" }, select: { day: true, listing: { select: { title: true, locality: { select: { name: true } } } } } },
    },
  });
  if (!u) throw notFound("We couldn't find that buyer.");
  const place = (l: { title: string; locality: { name: string } | null }) => [l.title, l.locality?.name].filter(Boolean).join(", ");
  return {
    lines: kept([
      ["Saved", u.savedListings.map((s) => place(s.listing)).join("; ")],
      ["Visits asked for", u.visitRequests.map((v) => `${place(v.listing)} (${formatDay(v.day)})`).join("; ")],
      ["Why they're blocked", u.suspendedReason],
    ]),
  };
}

/** Active or Blocked. Only buyer accounts: this can't reach panel users. */
export async function setBuyersActive(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  const users = await prisma.user.findMany({ where: { id: { in: ids }, kind: "BUYER", status: on ? "SUSPENDED" : "ACTIVE" }, select: { id: true } });
  for (const u of users) await setSuspended(actor, u.id, !on);
  return users.length;
}

const ALREADY = "This number already has a buyer account.";

/**
 * A buyer our team signs up by hand (someone who called or walked in). Like any buyer they sign in
 * on the buyer site with a WhatsApp code to this number (DESIGN_GUIDE 5.12); the number counts as
 * checked from their first code.
 */
export async function addBuyer(actor: AdminActor, name: string, phone: string): Promise<void> {
  const local = normalizePhone(phone);
  if (!local) throw badInput({ phone: "Enter a Pakistani mobile number, like 0300 1234567" });
  const { phoneHash, phoneEnc } = protectPhone(local);
  const email = placeholderEmail(phoneHash);
  if (await prisma.user.findFirst({ where: { kind: "BUYER", OR: [{ phoneHash }, { email }] }, select: { id: true } })) throw conflict(ALREADY, { phone: ALREADY });
  const passwordHash = await unusableHash();
  try {
    await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { email, fullName: name, passwordHash, kind: "BUYER", status: "ACTIVE", source: "ADMIN", phoneHash, phoneEnc, buyer: { create: { name } } }, select: { id: true } });
      await audit(tx, { actorId: actor.id, action: "buyer.created", entity: "user", entityId: u.id, summary: `Added buyer ${name}`, ip: actor.ip });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict(ALREADY, { phone: ALREADY });
    throw e;
  }
}

export async function renameBuyer(actor: AdminActor, id: string, name: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id, ...isBuyer }, data: { fullName: name } });
    if (!count) throw notFound("We couldn't find that buyer.");
    await audit(tx, { actorId: actor.id, action: "buyer.updated", entity: "user", entityId: id, after: { name }, summary: `Renamed a buyer to ${name}`, ip: actor.ip });
  });
}

/** Removes buyer accounts for good. Coming visits are cancelled so the seller isn't left waiting. */
export async function deleteBuyers(actor: AdminActor, ids: string[]): Promise<number> {
  const users = await prisma.user.findMany({ where: { id: { in: ids }, ...isBuyer }, select: { id: true, fullName: true } });
  for (const u of users) {
    await prisma.visitRequest.updateMany({ where: { buyerUserId: u.id, day: { gte: today() } }, data: { status: "CANCELLED" } });
    await eraseAccount(u.id);
    await audit(prisma, { actorId: actor.id, action: "buyer.deleted", entity: "user", entityId: u.id, summary: `Deleted buyer ${u.fullName || "with no name"}`, ip: actor.ip });
  }
  return users.length;
}

// ---------------------------------------------------------------- visits

const VISIT_PILL: Record<string, { label: string; tone: PillTone }> = {
  REQUESTED: { label: "Waiting for seller", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "ok" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};
export const VISIT_STATUSES = ["REQUESTED", "CONFIRMED", "CANCELLED"] as const;
const VISIT_TABS = ["all", ...VISIT_STATUSES.map((s) => s.toLowerCase())];

/** Visit days are stored as plain dates (UTC midnight); the range comes in Karachi time. */
const visitDays = (v: string) => {
  const d = days(v);
  const plain = (x?: Date) => (x ? new Date(x.getTime() + 5 * 3_600_000) : undefined);
  return d && { gte: plain(d.gte), lt: plain(d.lt) };
};

const VISIT_FILTERS: FilterMap<Prisma.VisitRequestWhereInput> = {
  time: (v) => (v === "upcoming" ? { day: { gte: today() } } : v === "past" ? { day: { lt: today() } } : null),
  city: (v) => ({ listing: { region: { slug: v } } }),
  area: (v) => ({ listing: { locality: { slug: v } } }),
  day: (v) => when(visitDays(v), (day) => ({ day })),
  asked: (v) => when(days(v), (createdAt) => ({ createdAt })),
};

const visitWhere = (p: ListParams, tab = p.tab): Prisma.VisitRequestWhereInput => ({
  AND: [
    tab !== "all" && VISIT_TABS.includes(tab) ? { status: tab.toUpperCase() } : {},
    ...filterWhere(p, VISIT_FILTERS),
    p.q ? { OR: [{ buyer: { fullName: has(p.q) } }, { listing: { title: has(p.q) } }, { listing: { customer: customerHas(p.q) } }, ...refSearch(p.q)] } : {},
  ],
});
const VISIT_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.VisitRequestOrderByWithRelationInput> = {
  buyer: (d) => ({ buyer: { fullName: d } }),
  property: (d) => ({ listing: { title: d } }),
  area: (d) => ({ listing: { locality: { name: d } } }),
  day: (d) => ({ day: d }),
  asked: (d) => ({ createdAt: d }),
  status: (d) => ({ status: d }),
};

export async function listBuyerVisits(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.visitRequest.findMany({
      where: visitWhere(p),
      orderBy: orderFor(p.sort, VISIT_SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        day: true,
        slot: true,
        note: true,
        status: true,
        createdAt: true,
        buyer: { select: { fullName: true, phoneEnc: true } },
        listing: { select: { id: true, title: true, locality: { select: { name: true } }, region: { select: { name: true } }, customer: CUSTOMER } },
      },
    }),
    prisma.visitRequest.count({ where: visitWhere(p) }),
    tabCounts(VISIT_TABS, (t) => prisma.visitRequest.count({ where: visitWhere(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((v): Row => {
      const phone = revealPhone(v.buyer.phoneEnc);
      return {
        id: v.id,
        cells: {
          id: shortRef("VS", v.id),
          buyer: v.buyer.fullName || "No name given",
          phone: phone ? maskPhone(phone) : null,
          property: v.listing.title,
          listing: listingRef(v.listing.id),
          area: v.listing.locality?.name ?? null,
          city: v.listing.region.name,
          seller: customerName(v.listing.customer),
          day: formatDay(v.day),
          time: slotText(v.slot),
          asked: formatDay(v.createdAt),
          note: v.note,
          status: VISIT_PILL[v.status] ?? null,
        },
        moves: VISIT_STATUSES.filter((s) => s !== v.status).map((value) => ({ value, label: VISIT_PILL[value]!.label })),
        values: { status: v.status },
      };
    }),
  };
}

export async function visitStats(): Promise<StatSet> {
  const n = (w: Prisma.VisitRequestWhereInput) => prisma.visitRequest.count({ where: w });
  const [all, waiting, confirmed, cancelled, coming, month] = await Promise.all([
    n({}),
    n({ status: "REQUESTED" }),
    n({ status: "CONFIRMED" }),
    n({ status: "CANCELLED" }),
    n({ day: { gte: today() } }),
    n({ createdAt: { gte: startOfMonth() } }),
  ]);
  return {
    total: { label: "Total visits", value: all, icon: "pin" },
    types: [
      { label: "Waiting for seller", value: waiting, icon: "clock", tone: "info" },
      { label: "Confirmed", value: confirmed, icon: "check", tone: "ok" },
      { label: "Cancelled", value: cancelled, icon: "x" },
    ],
    ends: [
      { label: "Coming up", value: coming, icon: "cal", tone: "acc" },
      { label: "Past", value: all - coming, icon: "archive" },
    ],
    more: [{ label: "Asked this month", value: month, icon: "people" }],
  };
}

export async function editVisit(actor: AdminActor, id: string, status: (typeof VISIT_STATUSES)[number]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.visitRequest.updateMany({ where: { id }, data: { status } });
    if (!count) throw notFound("We couldn't find that visit.");
    await audit(tx, { actorId: actor.id, action: "visit.updated", entity: "visitRequest", entityId: id, after: { status }, summary: `Visit set to ${VISIT_PILL[status]!.label}`, ip: actor.ip });
  });
}

/** The status dropdown of the visits list. */
export async function setVisitState(actor: AdminActor, id: string, to: string): Promise<string> {
  const status = VISIT_STATUSES.find((s) => s === to);
  if (!status) throw notFound("A visit has no such status.");
  await editVisit(actor, id, status);
  return `Visit set to ${VISIT_PILL[status]!.label}`;
}

export async function deleteVisits(actor: AdminActor, ids: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.visitRequest.deleteMany({ where: { id: { in: ids } } });
    if (count) await audit(tx, { actorId: actor.id, action: "visit.deleted", entity: "visitRequest", entityId: ids.length === 1 ? ids[0] : null, after: { ids }, summary: `Deleted ${count === 1 ? "a visit" : `${count} visits`}`, ip: actor.ip });
    return count;
  });
}

// ---------------------------------------------------------------- messages and complaints

const SUPPORT_FILTERS: FilterMap<Prisma.SupportRequestWhereInput> = {
  kind: (v) => when(oneOf(v, ["MESSAGE", "COMPLAINT"]), (kind) => ({ kind })),
  topic: (v) => ({ topic: v }),
  share: (v) => yesNo<Prisma.SupportRequestWhereInput>(v, { consent: true }, { consent: false }),
  received: (v) => when(days(v), (createdAt) => ({ createdAt })),
  closed: (v) => when(days(v), (closedAt) => ({ closedAt })),
};

const supportWhere = (p: ListParams, tab = p.tab): Prisma.SupportRequestWhereInput => ({
  AND: [tab === "open" || tab === "closed" ? { status: tab.toUpperCase() } : {}, ...filterWhere(p, SUPPORT_FILTERS), p.q ? { OR: [{ name: has(p.q) }, { ref: has(p.q) }, { listingRef: has(p.q) }, { body: has(p.q) }] } : {}],
});
const SUPPORT_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.SupportRequestOrderByWithRelationInput> = {
  name: (d) => ({ name: d }),
  kind: (d) => ({ kind: d }),
  topic: (d) => ({ topic: d }),
  received: (d) => ({ createdAt: d }),
  closed: (d) => ({ closedAt: { sort: d, nulls: "last" } }),
  status: (d) => ({ status: d }),
};

export async function listSupport(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.supportRequest.findMany({
      where: supportWhere(p),
      // open ones first, oldest on top: those have waited longest
      orderBy: p.sort ? orderFor(p.sort, SUPPORT_SORTS, { createdAt: "asc" }, { id: "asc" }) : [{ status: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      ...pageWindow(p, take),
    }),
    prisma.supportRequest.count({ where: supportWhere(p) }),
    tabCounts(["all", "open", "closed"], (t) => prisma.supportRequest.count({ where: supportWhere(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map((s): Row => {
      const phone = revealPhone(s.phoneEnc);
      return {
        id: s.id,
        cells: {
          id: s.ref,
          name: s.name,
          phone: phone ? maskPhone(phone) : null,
          email: s.email,
          kind: s.kind === "COMPLAINT" ? { label: "Complaint", tone: "warn" } : { label: "Message", tone: "neutral" },
          topic: s.topic,
          listing: s.listingRef,
          body: s.body,
          share: s.kind === "COMPLAINT" ? yesNoPill(s.consent) : null,
          received: formatDateTime(s.createdAt.toISOString()),
          closed: formatDay(s.closedAt),
          status: s.status === "OPEN" ? { label: "Open", tone: "info" } : { label: "Closed", tone: "neutral" },
        },
        // "on" = still open
        toggle: { on: s.status === "OPEN" },
      };
    }),
  };
}

export async function supportStats(): Promise<StatSet> {
  const n = (w: Prisma.SupportRequestWhereInput) => prisma.supportRequest.count({ where: w });
  const late = new Date(Date.now() - 48 * 3_600_000);
  const [all, complaints, open, closed, waiting, month] = await Promise.all([n({}), n({ kind: "COMPLAINT" }), n({ status: "OPEN" }), n({ status: "CLOSED" }), n({ kind: "COMPLAINT", status: "OPEN", createdAt: { lt: late } }), n({ createdAt: { gte: startOfMonth() } })]);
  return {
    total: { label: "Total messages", value: all, icon: "inbox" },
    types: [
      { label: "Complaints", value: complaints, icon: "flag", tone: "acc" },
      { label: "Messages", value: all - complaints, icon: "chat" },
    ],
    ends: onOff(open, closed, "Open", "Closed"),
    more: [
      { label: "Complaints open over 48 hours", value: waiting, icon: "alert", tone: "warn" },
      { label: "This month", value: month, icon: "cal" },
    ],
  };
}

/** The number to call back; the list only shows part of it. */
export async function supportDetails(id: string): Promise<RecordDetails> {
  const s = await prisma.supportRequest.findUnique({ where: { id }, select: { phoneEnc: true } });
  if (!s) throw notFound("We couldn't find that message.");
  const phone = revealPhone(s.phoneEnc);
  return { lines: kept([["Full number", phone]]), link: phone ? { label: "Call", href: `tel:${phone}` } : undefined };
}

/** Topics people have written about, for the filter. */
export async function supportTopics() {
  const rows = await prisma.supportRequest.findMany({ distinct: ["topic"], select: { topic: true } });
  return byLabel(rows.map((r) => ({ value: r.topic, label: r.topic })));
}

/** Open or Closed. */
export async function setSupportOpen(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  const rows = await prisma.supportRequest.findMany({ where: { id: { in: ids }, status: on ? "CLOSED" : "OPEN" }, select: { id: true, ref: true } });
  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      await tx.supportRequest.update({ where: { id: r.id }, data: { status: on ? "OPEN" : "CLOSED", closedAt: on ? null : new Date() } });
      await audit(tx, { actorId: actor.id, action: on ? "support.reopened" : "support.closed", entity: "supportRequest", entityId: r.id, summary: `${on ? "Reopened" : "Closed"} ${r.ref}`, ip: actor.ip });
    }
  });
  return rows.length;
}

export async function deleteSupport(actor: AdminActor, ids: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.supportRequest.findMany({ where: { id: { in: ids } }, select: { ref: true } });
    await tx.supportRequest.deleteMany({ where: { id: { in: ids } } });
    if (rows.length) await audit(tx, { actorId: actor.id, action: "support.deleted", entity: "supportRequest", entityId: ids.length === 1 ? ids[0] : null, summary: `Deleted ${rows.map((r) => r.ref).join(", ")}`, ip: actor.ip });
    return rows.length;
  });
}

/** For the numbers per filter. */
export const countBuyers = (p: ListParams) => prisma.user.count({ where: buyerWhere(p) });
export const countVisits = (p: ListParams) => prisma.visitRequest.count({ where: visitWhere(p) });
export const countSupport = (p: ListParams) => prisma.supportRequest.count({ where: supportWhere(p) });

/** The edit page's values. */
export async function buyerForm(id: string): Promise<Record<string, string> | null> {
  const u = await prisma.user.findFirst({ where: { id, ...isBuyer }, select: { fullName: true } });
  return u && { name: u.fullName };
}

/** The edit page's values of a visit. */
export async function visitForm(id: string): Promise<Record<string, string> | null> {
  const v = await prisma.visitRequest.findUnique({ where: { id }, select: { status: true } });
  return v && { status: v.status };
}
