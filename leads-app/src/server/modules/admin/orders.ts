import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { listingRef } from "@/features/buyer/format";
import { daysLeft, isBehind } from "@/lib/admin/orders";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { formatDay, formatPkr, formatPkrFull } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, isUniqueViolation, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { notifyUser } from "@/server/modules/notifications/service";
import { days, filterWhere, has, oneOf, range, refSearch, when, type FilterMap } from "./filters";
import { awaitTransfer } from "@/server/modules/orders/payments";
import { createOrder, endOrder } from "@/server/modules/orders/service";
import type { AdminActor } from "./guard";
import { recordPayment } from "./payments";
import { big, CUSTOMER, customerHas, customerName, onOff, startOfMonth, tabCounts } from "./lists";

/** Orders (ADMIN_BUILD 6.7): 60-day lead packages; missed leads are paid back as cashback. */

const STATUS: Record<OrderStatus, { label: string; tone: PillTone }> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "info" },
  ACTIVE: { label: "On track", tone: "ok" },
  COMPLETED: { label: "Done", tone: "ok" },
  EXPIRED: { label: "Ended", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

const window = { deliveredCount: true, leadCount: true, windowStartsAt: true, windowEndsAt: true } as const;
const pace = (o: { deliveredCount: number; leadCount: number; windowStartsAt: Date | null; windowEndsAt: Date | null }) =>
  isBehind({ delivered: o.deliveredCount, bought: o.leadCount, start: o.windowStartsAt, end: o.windowEndsAt });

/** "Behind" is worked out from the dates, so it is resolved to ids first. */
async function behindIds(): Promise<string[]> {
  const active = await prisma.order.findMany({ where: { status: "ACTIVE", archivedAt: null }, select: { id: true, ...window } });
  return active.filter(pace).map((o) => o.id);
}

const FILTERS: FilterMap<Prisma.OrderWhereInput> = {
  plan: (v) => (/^[0-9a-f-]{36}$/i.test(v) ? { packagePlanId: v } : null),
  customer: (v) => when(oneOf(v, ["OWNER", "AGENT", "AGENCY"]), (kind) => ({ customer: { kind } })),
  city: (v) => ({ listing: { region: { slug: v } } }),
  price: (v) => when(range(v), (pricePkr) => ({ pricePkr })),
  bought: (v) => when(days(v), (createdAt) => ({ createdAt })),
  ends: (v) => when(days(v), (windowEndsAt) => ({ windowEndsAt })),
};

const where = (p: ListParams, tab: string, behind: string[]): Prisma.OrderWhereInput => ({
  AND: [
    archiveScope(tab),
    tab === "active" ? { status: "ACTIVE", id: { notIn: behind } } : {},
    tab === "behind" ? { id: { in: behind } } : {},
    tab === "unpaid" ? { status: "PENDING_PAYMENT" } : {},
    tab === "done" ? { status: { in: ["COMPLETED", "EXPIRED", "CANCELLED"] } } : {},
    tab === "cashback" ? { cashback: { is: { status: "PENDING" } } } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ customer: customerHas(p.q) }, { listing: { title: has(p.q) } }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.OrderOrderByWithRelationInput> = {
  customer: (d) => ({ customer: { customer: { displayName: d } } }),
  property: (d) => ({ listing: { title: d } }),
  plan: (d) => ({ packagePlan: { name: d } }),
  price: (d) => ({ pricePkr: d }),
  delivered: (d) => ({ deliveredCount: d }),
  bought: (d) => ({ createdAt: d }),
  ends: (d) => ({ windowEndsAt: { sort: d, nulls: "last" } }),
};

/** Cashback still to be paid out (the worker or a sold listing made it, nobody has paid it yet). */
const owed = <T extends { status: string }>(c: T | null): c is T => c?.status === "PENDING";

/** A date field's value ("2026-12-14") for a day in Karachi. */
const dayValue = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(d) : "");

export async function listOrders(p: ListParams, take?: number): Promise<ListResult> {
  const behind = await behindIds();
  const [rows, total, counts] = await Promise.all([
    prisma.order.findMany({
      where: where(p, p.tab, behind),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        status: true,
        pricePkr: true,
        pricePerLeadPkr: true,
        createdAt: true,
        archivedAt: true,
        ...window,
        packagePlan: { select: { name: true } },
        listing: { select: { id: true, title: true } },
        customer: CUSTOMER,
        cashback: { select: { status: true, amountPkr: true, undeliveredCount: true } },
      },
    }),
    prisma.order.count({ where: where(p, p.tab, behind) }),
    tabCounts(["all", "active", "behind", "unpaid", "done", "cashback", "archived"], (t) => prisma.order.count({ where: where(p, t, behind) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("OR", r.id),
          customer: customerName(r.customer),
          property: r.listing.title,
          listing: listingRef(r.listing.id),
          plan: r.packagePlan.name,
          price: big(r.pricePkr),
          perLead: big(r.pricePerLeadPkr),
          delivered: { value: r.deliveredCount, max: r.leadCount },
          bought: formatDay(r.createdAt),
          starts: formatDay(r.windowStartsAt),
          ends: formatDay(r.windowEndsAt),
          left: r.status === "ACTIVE" ? daysLeft(r.windowEndsAt) : null,
          status: owed(r.cashback) ? { label: "Cashback due", tone: "warn" } : r.status === "ACTIVE" && behind.includes(r.id) ? { label: "Behind", tone: "warn" } : STATUS[r.status],
        },
        moves: ORDER_MOVES[r.status],
        // only a running package has an end date and leads to change
        values: r.status === "ACTIVE" ? { endsOn: dayValue(r.windowEndsAt) } : undefined,
        // what Cashback paid says before it is marked
        meta: owed(r.cashback) ? { cashback: formatPkrFull(r.cashback.amountPkr), missed: String(r.cashback.undeliveredCount), customer: customerName(r.customer) } : undefined,
      }),
    ),
  };
}

export async function orderStats(): Promise<StatSet> {
  const live = notArchived();
  const n = (w: Prisma.OrderWhereInput) => prisma.order.count({ where: { ...live, ...w } });
  const behind = await behindIds();
  const [all, unpaid, done, ended, cancelled, onTrack, late, month, sums, value, cashback] = await Promise.all([
    n({}),
    n({ status: "PENDING_PAYMENT" }),
    n({ status: "COMPLETED" }),
    n({ status: "EXPIRED" }),
    n({ status: "CANCELLED" }),
    n({ status: "ACTIVE", id: { notIn: behind } }),
    n({ status: "ACTIVE", id: { in: behind } }),
    n({ createdAt: { gte: startOfMonth() } }),
    prisma.order.aggregate({ where: { ...live, status: "ACTIVE" }, _sum: { deliveredCount: true, leadCount: true } }),
    prisma.order.aggregate({ where: { ...live, status: { in: ["ACTIVE", "COMPLETED", "EXPIRED"] } }, _sum: { pricePkr: true } }),
    prisma.cashback.aggregate({ where: { status: "PENDING" }, _sum: { amountPkr: true } }),
  ]);
  return {
    total: { label: "Total orders", value: all, icon: "box" },
    types: [
      { label: "Awaiting payment", value: unpaid, icon: "clock", tone: "info" },
      { label: "Done", value: done, icon: "flag", tone: "acc" },
      { label: "Ended", value: ended, icon: "cal" },
      { label: "Cancelled", value: cancelled, icon: "x" },
    ],
    ends: onOff(onTrack, late, "On track", "Behind"),
    more: [
      { label: "Leads to deliver", value: (sums._sum.leadCount ?? 0) - (sums._sum.deliveredCount ?? 0), icon: "tray", tone: "acc" },
      { label: "Worth of packages", value: formatPkr(value._sum.pricePkr ?? BigInt(0)), icon: "cash" },
      { label: "Cashback due", value: formatPkr(cashback._sum.amountPkr ?? BigInt(0)), icon: "wallet" },
      { label: "Bought this month", value: month, icon: "cal" },
    ],
  };
}

export async function orderDetails(id: string): Promise<RecordDetails> {
  const o = await prisma.order.findUnique({ where: { id }, select: { cashback: true, payments: { orderBy: { createdAt: "asc" }, select: { provider: true, providerRef: true, amountPkr: true, status: true, createdAt: true } }, campaign: { select: { status: true } } } });
  if (!o) throw notFound("We couldn't find that order.");
  const word = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
  return {
    lines: [
      ...o.payments.map((p) => ({ label: `Payment, ${formatDay(p.createdAt)}`, value: `${formatPkrFull(p.amountPkr)} · ${word(p.status)}${p.providerRef ? ` · ${p.providerRef}` : ""}` })),
      ...(o.campaign ? [{ label: "Campaign", value: word(o.campaign.status) }] : []),
      ...(o.cashback
        ? [{ label: "Cashback", value: [`${formatPkrFull(o.cashback.amountPkr)} for ${o.cashback.undeliveredCount} missed leads`, word(o.cashback.status), o.cashback.paidAt ? formatDay(o.cashback.paidAt) : null, o.cashback.providerRef].filter(Boolean).join(" · ") }]
        : []),
    ],
  };
}

/**
 * Changes a running package: its last day (the 60-day cashback rule then counts from the new day)
 * and how many leads it owes (a gift, or a deal made on the phone). The price stays what was paid.
 */
export async function editOrder(actor: AdminActor, id: string, endsOn: string, leadCount: number): Promise<void> {
  const end = new Date(`${endsOn}T23:59:59+05:00`);
  if (end.getTime() <= Date.now()) throw badInput({ endsOn: "Pick a day that hasn't passed" });
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id }, select: { windowEndsAt: true, status: true, leadCount: true, deliveredCount: true } });
    if (!o) throw notFound("We couldn't find that order.");
    if (o.status !== "ACTIVE") throw conflict("Only a running package can be changed.");
    if (leadCount < o.deliveredCount) throw badInput({ leadCount: `${o.deliveredCount} are already delivered` });
    await tx.order.update({ where: { id }, data: { windowEndsAt: end, leadCount } });
    const said = [dayValue(o.windowEndsAt) !== endsOn && `ends ${formatDay(end)}`, o.leadCount !== leadCount && `${leadCount} leads`].filter(Boolean).join(", ");
    await audit(tx, { actorId: actor.id, action: "order.updated", entity: "order", entityId: id, before: { endsOn: dayValue(o.windowEndsAt), leadCount: o.leadCount }, after: { endsOn, leadCount }, summary: said ? `Changed a package: ${said}` : "Saved a package", ip: actor.ip });
  });
}

// ---------------------------------------------------------------- status by hand (DR-64)

const ORDER_MOVES: Partial<Record<OrderStatus, StatusMove[]>> = {
  PENDING_PAYMENT: [
    { value: "paid", label: "Paid", text: "Only if the money is in the account. The package starts and the customer is told." },
    { value: "cancelled", label: "Cancelled", text: "The customer can buy a package for this listing again." },
  ],
  ACTIVE: [{ value: "ended", label: "Ended", text: "The package ends today and its campaign stops. Leads we still owe are paid back as cashback. This can't be undone." }],
  CANCELLED: [{ value: "unpaid", label: "Awaiting payment", text: "The customer can pay for it again." }],
};

export async function setOrderState(actor: AdminActor, id: string, to: string): Promise<string> {
  const o = await prisma.order.findFirst({ where: { id, ...notArchived() } });
  if (!o) throw notFound("We couldn't find that order.");
  const move = ORDER_MOVES[o.status]?.find((m) => m.value === to);
  if (!move) throw conflict("This order can't be set to that from where it is now.");
  if (to === "paid") {
    await recordPayment(actor, id, "");
    return "Payment recorded · the package has started";
  }
  try {
    return await prisma.$transaction(async (tx) => {
      let said = `Order set to ${move.label}`;
      if (to === "ended") {
        // locked first, so a lead delivered at this moment is counted before the missing ones are
        await tx.$queryRaw`SELECT 1 FROM app.orders WHERE id = ${id}::uuid FOR UPDATE`;
        const fresh = await tx.order.findUniqueOrThrow({ where: { id } });
        if (fresh.status !== "ACTIVE") throw conflict("This package has already ended.");
        const missing = await endOrder(tx, fresh, new Date());
        said = missing ? `Package ended · ${missing} missed ${missing === 1 ? "lead is" : "leads are"} due as cashback` : "Package ended";
      } else {
        const { count } = await tx.order.updateMany({ where: { id, status: o.status }, data: { status: to === "cancelled" ? "CANCELLED" : "PENDING_PAYMENT" } });
        if (!count) throw conflict("Someone changed this order a moment ago. Reload the page and try again.");
        // the transfer nobody will make, and the one that may come after all
        if (to === "cancelled") await tx.payment.updateMany({ where: { orderId: id, status: "PENDING" }, data: { status: "FAILED" } });
        else {
          const last = await tx.payment.findFirst({ where: { orderId: id, provider: "BANK_TRANSFER", status: "FAILED" }, orderBy: { createdAt: "desc" }, select: { id: true } });
          if (last) await tx.payment.update({ where: { id: last.id }, data: { status: "PENDING" } });
          else await awaitTransfer(tx, o);
        }
      }
      await audit(tx, { actorId: actor.id, action: "order.updated", entity: "order", entityId: id, before: { status: o.status }, after: { to }, summary: said, ip: actor.ip });
      return said;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("This listing already has another order waiting for payment.");
    throw e;
  }
}

/** Buys a package for a customer by bank transfer; it starts when the payment is confirmed. */
export async function addOrder(actor: AdminActor, listingId: string, planId: string): Promise<void> {
  const l = await prisma.listing.findUnique({ where: { id: listingId }, select: { customerId: true, title: true } });
  if (!l) throw badInput({ listingId: "Pick a listing" });
  const { orderId } = await createOrder(l.customerId, listingId, planId);
  await prisma.$transaction(async (tx) => {
    await awaitTransfer(tx, await tx.order.findUniqueOrThrow({ where: { id: orderId } }));
    await audit(tx, { actorId: actor.id, action: "order.created", entity: "order", entityId: orderId, after: { listingId, planId }, summary: `Added a package for ${l.title}`, ip: actor.ip });
  });
}

/**
 * Records that the cashback of an ended package was paid out (by bank or wallet transfer, outside
 * the app). The customer is told. Returns the amount, for the message.
 */
export async function payCashback(actor: AdminActor, orderId: string, reference: string): Promise<string> {
  const ref = reference.trim() || null;
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { customerId: true, cashback: true, listing: { select: { title: true } } } });
    if (!o) throw notFound("We couldn't find that order.");
    const c = o.cashback;
    if (!c) throw conflict("This order has no cashback.");
    // the guard makes a second click (or a second admin) a no-op instead of a second payout record
    const { count } = await tx.cashback.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "PAID", paidAt: new Date(), providerRef: ref } });
    if (count === 0) throw conflict("This cashback is already paid.");
    await notifyUser(tx, o.customerId, "CASHBACK_PAID", { orderId, amountPkr: c.amountPkr.toString(), undeliveredCount: c.undeliveredCount });
    const amount = formatPkrFull(c.amountPkr);
    await audit(tx, { actorId: actor.id, action: "cashback.paid", entity: "order", entityId: orderId, before: { cashback: "PENDING" }, after: { cashback: "PAID", amountPkr: c.amountPkr.toString(), providerRef: ref }, summary: `Paid ${amount} cashback for ${o.listing.title}`, ip: actor.ip });
    return amount;
  });
}

/** The edit page's values; only a running package can be changed. */
export async function orderForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.order.findFirst({ where: { id, ...notArchived(), status: "ACTIVE" }, select: { windowEndsAt: true, leadCount: true } });
  return r && { endsOn: dayValue(r.windowEndsAt), leadCount: String(r.leadCount) };
}
