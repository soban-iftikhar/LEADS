import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { can } from "@/lib/access/modules";
import { formatRelative, maskPhone } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { today, visitWhen } from "@/server/modules/visits/service";
import { listingRef } from "@/features/buyer/format";
import type { AdminActor } from "./guard";
import { setSuspended } from "./service";

/** Buyers module: accounts from leads.pk, the visits they ask for, and contact-page messages. */

type Viewer = Pick<AdminActor, "grants">;
const mayUpdate = (a?: Viewer) => !!a && can(a.grants, "buyers", "update");
const has = (q: string) => ({ contains: q, mode: "insensitive" as const });

// ---------------------------------------------------------------- accounts

const BUYER_TABS = ["all", "active", "disabled"] as const;
const buyerWhere = (p: ListParams, tab = p.tab): Prisma.UserWhereInput => ({
  kind: "BUYER",
  // a number that never entered its code is not a buyer yet
  phoneVerifiedAt: { not: null },
  status: tab === "active" ? "ACTIVE" : tab === "disabled" ? "SUSPENDED" : { not: "DELETED" },
  ...(p.q ? { fullName: has(p.q) } : {}),
});
const BUYER_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  buyer: (d) => ({ fullName: d }),
  saved: (d) => ({ savedListings: { _count: d } }),
  visits: (d) => ({ visitRequests: { _count: d } }),
  joined: (d) => ({ createdAt: d }),
  last: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
};

export async function listBuyers(p: ListParams, actor?: Viewer, take?: number): Promise<ListResult> {
  const [rows, total, ...counts] = await Promise.all([
    prisma.user.findMany({
      where: buyerWhere(p),
      orderBy: orderFor(p.sort, BUYER_SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: { id: true, fullName: true, phoneEnc: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { savedListings: true, visitRequests: true, buyerContacts: true } } },
    }),
    prisma.user.count({ where: buyerWhere(p) }),
    ...BUYER_TABS.map((t) => prisma.user.count({ where: buyerWhere(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(BUYER_TABS.map((t, i) => [t, counts[i]!])),
    rows: rows.map((u): Row => {
      const phone = revealPhone(u.phoneEnc);
      const name = u.fullName || "No name given";
      const off = u.status === "SUSPENDED";
      return {
        id: u.id,
        cells: {
          buyer: { a: name, b: phone ? maskPhone(phone) : null },
          saved: u._count.savedListings,
          visits: u._count.visitRequests,
          contacted: u._count.buyerContacts,
          joined: formatRelative(u.createdAt.toISOString()),
          last: u.lastLoginAt ? formatRelative(u.lastLoginAt.toISOString()) : "never",
          status: off ? { label: "Disabled", tone: "warn" } : { label: "Active", tone: "ok" },
        },
        action: !mayUpdate(actor)
          ? null
          : off
            ? { label: "Enable" }
            : { label: "Disable", confirm: { title: `Disable ${name}?`, text: "They are signed out and can't contact sellers or book visits until you enable them again.", label: "Disable" } },
      };
    }),
  };
}

/** Disable active buyers, enable disabled ones. Only buyer accounts: this can't reach panel users. */
export async function toggleBuyers(actor: AdminActor, ids: string[]): Promise<{ off: number; on: number }> {
  const users = await prisma.user.findMany({ where: { id: { in: ids }, kind: "BUYER", status: { in: ["ACTIVE", "SUSPENDED"] } }, select: { id: true, status: true } });
  for (const u of users) await setSuspended(actor, u.id, u.status === "ACTIVE");
  const off = users.filter((u) => u.status === "ACTIVE").length;
  return { off, on: users.length - off };
}

// ---------------------------------------------------------------- visits

const VISIT_PILL: Record<string, { label: string; tone: PillTone }> = {
  REQUESTED: { label: "Waiting for seller", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "ok" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};
const VISIT_TABS = ["all", "requested", "confirmed", "cancelled"] as const;
const visitWhere = (p: ListParams, tab = p.tab): Prisma.VisitRequestWhereInput => ({
  ...(tab !== "all" && (VISIT_TABS as readonly string[]).includes(tab) ? { status: tab.toUpperCase() } : {}),
  ...(p.filter === "upcoming" ? { day: { gte: today() } } : p.filter === "past" ? { day: { lt: today() } } : {}),
  ...(p.q ? { OR: [{ buyer: { fullName: has(p.q) } }, { listing: { title: has(p.q) } }, { listing: { customer: { customer: { displayName: has(p.q) } } } }] } : {}),
});
const VISIT_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.VisitRequestOrderByWithRelationInput> = {
  when: (d) => ({ day: d }),
  buyer: (d) => ({ buyer: { fullName: d } }),
  asked: (d) => ({ createdAt: d }),
};

export async function listBuyerVisits(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, ...counts] = await Promise.all([
    prisma.visitRequest.findMany({
      where: visitWhere(p),
      orderBy: orderFor(p.sort, VISIT_SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        day: true,
        slot: true,
        status: true,
        createdAt: true,
        buyer: { select: { fullName: true, phoneEnc: true } },
        listing: { select: { id: true, title: true, locality: { select: { name: true } }, customer: { select: { fullName: true, customer: { select: { displayName: true } } } } } },
      },
    }),
    prisma.visitRequest.count({ where: visitWhere(p) }),
    ...VISIT_TABS.map((t) => prisma.visitRequest.count({ where: visitWhere(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(VISIT_TABS.map((t, i) => [t, counts[i]!])),
    rows: rows.map((v): Row => {
      const phone = revealPhone(v.buyer.phoneEnc);
      return {
        id: v.id,
        cells: {
          buyer: { a: v.buyer.fullName || "No name given", b: phone ? maskPhone(phone) : null },
          property: { a: [v.listing.title, v.listing.locality?.name].filter(Boolean).join(", "), b: listingRef(v.listing.id) },
          seller: v.listing.customer.customer?.displayName ?? v.listing.customer.fullName,
          when: visitWhen(v),
          asked: formatRelative(v.createdAt.toISOString()),
          status: VISIT_PILL[v.status] ?? null,
        },
      };
    }),
  };
}

// ---------------------------------------------------------------- messages and complaints

const SUPPORT_TABS = ["all", "open", "closed"] as const;
const supportWhere = (p: ListParams, tab = p.tab): Prisma.SupportRequestWhereInput => ({
  ...(tab === "open" || tab === "closed" ? { status: tab.toUpperCase() } : {}),
  ...(p.filter === "message" || p.filter === "complaint" ? { kind: p.filter.toUpperCase() } : {}),
  ...(p.q ? { OR: [{ name: has(p.q) }, { ref: has(p.q) }, { listingRef: has(p.q) }] } : {}),
});
const SUPPORT_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.SupportRequestOrderByWithRelationInput> = {
  from: (d) => ({ name: d }),
  topic: (d) => ({ topic: d }),
  age: (d) => ({ createdAt: d === "asc" ? "desc" : "asc" }),
};

export async function listSupport(p: ListParams, actor?: Viewer, take?: number): Promise<ListResult> {
  const [rows, total, ...counts] = await Promise.all([
    prisma.supportRequest.findMany({
      where: supportWhere(p),
      // open ones first, oldest on top: those have waited longest
      orderBy: p.sort ? orderFor(p.sort, SUPPORT_SORTS, { createdAt: "asc" }, { id: "asc" }) : [{ status: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      ...pageWindow(p.page, take),
      select: { id: true, ref: true, kind: true, name: true, topic: true, listingRef: true, status: true, createdAt: true },
    }),
    prisma.supportRequest.count({ where: supportWhere(p) }),
    ...SUPPORT_TABS.map((t) => prisma.supportRequest.count({ where: supportWhere(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(SUPPORT_TABS.map((t, i) => [t, counts[i]!])),
    rows: rows.map(
      (s): Row => ({
        id: s.id,
        cells: {
          from: { a: s.name, b: s.ref },
          kind: s.kind === "COMPLAINT" ? { label: "Complaint", tone: "warn" } : { label: "Message", tone: "neutral" },
          topic: s.listingRef ? `${s.topic} · ${s.listingRef}` : s.topic,
          age: formatRelative(s.createdAt.toISOString()),
          status: s.status === "OPEN" ? { label: "Open", tone: "info" } : { label: "Closed", tone: "neutral" },
        },
        meta: { name: s.name },
        action: mayUpdate(actor) ? { label: s.status === "OPEN" ? "Close" : "Reopen" } : null,
      }),
    ),
  };
}

export type SupportDetails = { lines: { label: string; value: string }[]; body: string; phone: string | null };

export async function supportDetails(id: string): Promise<SupportDetails> {
  const s = await prisma.supportRequest.findUnique({ where: { id } });
  if (!s) throw notFound("We couldn't find that message.");
  const phone = revealPhone(s.phoneEnc);
  const lines: [string, string | null][] = [
    ["Reference", s.ref],
    ["Topic", s.topic],
    ["Listing", s.listingRef],
    ["Phone", phone],
    ["Email", s.email],
    ["May share with the seller", s.kind === "COMPLAINT" ? (s.consent ? "Yes" : "No") : null],
  ];
  return { lines: lines.filter((l): l is [string, string] => !!l[1]).map(([label, value]) => ({ label, value })), body: s.body, phone };
}

/** Close open ones, reopen closed ones. */
export async function toggleSupport(actor: AdminActor, ids: string[]): Promise<{ closed: number; reopened: number }> {
  const rows = await prisma.supportRequest.findMany({ where: { id: { in: ids } }, select: { id: true, ref: true, status: true } });
  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const close = r.status === "OPEN";
      await tx.supportRequest.update({ where: { id: r.id }, data: { status: close ? "CLOSED" : "OPEN", closedAt: close ? new Date() : null } });
      await audit(tx, { actorId: actor.id, action: close ? "support.closed" : "support.reopened", entity: "supportRequest", entityId: r.id, summary: `${close ? "Closed" : "Reopened"} ${r.ref}`, ip: actor.ip });
    }
  });
  const closed = rows.filter((r) => r.status === "OPEN").length;
  return { closed, reopened: rows.length - closed };
}
