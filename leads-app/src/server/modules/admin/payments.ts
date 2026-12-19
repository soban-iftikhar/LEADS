import "server-only";
import type { PaymentStatus, Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { formatDay, formatPkr } from "@/lib/format";
import { byLabel } from "@/lib/options";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { awaitTransfer } from "@/server/modules/orders/payments";
import { dropUnstarted } from "@/server/modules/orders/service";
import { days, filterWhere, has, range, refSearch, when, type FilterMap } from "./filters";
import { confirmPaymentAsAdmin } from "./service";
import type { AdminActor } from "./guard";
import { CUSTOMER, customerHas, customerName, startOfMonth, tabCounts } from "./lists";

/** Payments (ADMIN_BUILD 6.7): money in. Bank transfers are confirmed here by hand. */

const STATUS: Record<PaymentStatus, { label: string; tone: PillTone }> = {
  SUCCEEDED: { label: "Paid", tone: "ok" },
  PENDING: { label: "Pending", tone: "info" },
  FAILED: { label: "Failed", tone: "warn" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};
const METHOD: Record<string, string> = { BANK_TRANSFER: "Bank transfer", JAZZCASH: "JazzCash", EASYPAISA: "Easypaisa", CARD: "Card" };
const TABS: Record<string, PaymentStatus> = { paid: "SUCCEEDED", pending: "PENDING", failed: "FAILED", refunded: "REFUNDED" };

const FILTERS: FilterMap<Prisma.PaymentWhereInput> = {
  method: (v) => ({ provider: v }),
  plan: (v) => (/^[0-9a-f-]{36}$/i.test(v) ? { order: { packagePlanId: v } } : null),
  amount: (v) => when(range(v), (amountPkr) => ({ amountPkr })),
  date: (v) => when(days(v), (createdAt) => ({ createdAt })),
};

const where = (p: ListParams, tab = p.tab): Prisma.PaymentWhereInput => ({
  AND: [
    archiveScope(tab),
    TABS[tab] ? { status: TABS[tab] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ providerRef: has(p.q) }, { order: { customer: customerHas(p.q) } }, { order: { listing: { title: has(p.q) } } }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.PaymentOrderByWithRelationInput> = {
  customer: (d) => ({ order: { customer: { customer: { displayName: d } } } }),
  plan: (d) => ({ order: { packagePlan: { name: d } } }),
  amount: (d) => ({ amountPkr: d }),
  method: (d) => ({ provider: d }),
  date: (d) => ({ createdAt: d }),
  status: (d) => ({ status: d }),
};

export async function listPayments(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.payment.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        orderId: true,
        provider: true,
        providerRef: true,
        amountPkr: true,
        status: true,
        createdAt: true,
        archivedAt: true,
        order: { select: { status: true, packagePlan: { select: { name: true } }, listing: { select: { title: true } }, customer: CUSTOMER } },
      },
    }),
    prisma.payment.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.payment.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("PY", r.id),
          order: shortRef("OR", r.orderId),
          customer: customerName(r.order.customer),
          plan: r.order.packagePlan.name,
          property: r.order.listing.title,
          amount: Number(r.amountPkr),
          method: METHOD[r.provider] ?? r.provider,
          reference: r.providerRef,
          date: formatDay(r.createdAt),
          status: STATUS[r.status],
        },
        // a transfer we have to check in the bank statement before the package starts
        action:
          r.status === "PENDING" && r.order.status === "PENDING_PAYMENT"
            ? { confirm: { title: "Confirm this payment?", text: `Only if the money is in the account${r.providerRef ? ` (reference ${r.providerRef})` : ""}. The package starts and the customer is told.`, label: "Confirm" } }
            : null,
        moves: PAYMENT_MOVES[r.status],
        values: { reference: r.providerRef ?? "" },
      }),
    ),
  };
}

export async function paymentStats(): Promise<StatSet> {
  const live = notArchived();
  const n = (status: PaymentStatus) => prisma.payment.count({ where: { ...live, status } });
  const sum = async (w: Prisma.PaymentWhereInput) => formatPkr((await prisma.payment.aggregate({ where: { ...live, status: "SUCCEEDED", ...w }, _sum: { amountPkr: true } }))._sum.amountPkr ?? BigInt(0));
  const [all, paid, pending, failed, refunded, collected, month, due, back] = await Promise.all([
    prisma.payment.count({ where: live }),
    n("SUCCEEDED"),
    n("PENDING"),
    n("FAILED"),
    n("REFUNDED"),
    sum({}),
    sum({ createdAt: { gte: startOfMonth() } }),
    prisma.cashback.aggregate({ where: { status: "PENDING" }, _sum: { amountPkr: true } }),
    prisma.cashback.aggregate({ where: { status: "PAID" }, _sum: { amountPkr: true } }),
  ]);
  return {
    total: { label: "Total payments", value: all, icon: "card" },
    types: [
      { label: "Paid", value: paid, icon: "check", tone: "ok" },
      { label: "Pending", value: pending, icon: "clock", tone: "info" },
      { label: "Failed", value: failed, icon: "alert", tone: "warn" },
      { label: "Refunded", value: refunded, icon: "refresh" },
    ],
    ends: [
      { label: "Collected", value: collected, icon: "cash", tone: "ok" },
      { label: "Cashback due", value: formatPkr(due._sum.amountPkr ?? BigInt(0)), icon: "wallet", tone: "warn" },
    ],
    more: [
      { label: "Collected this month", value: month, icon: "cal" },
      { label: "Cashback paid", value: formatPkr(back._sum.amountPkr ?? BigInt(0)), icon: "wallet" },
    ],
  };
}

/** Methods present in the data, for the filter. */
export async function methodOptions() {
  const rows = await prisma.payment.findMany({ distinct: ["provider"], select: { provider: true } });
  return byLabel(rows.map((r) => ({ value: r.provider, label: METHOD[r.provider] ?? r.provider })));
}

export async function confirmPayments(actor: AdminActor, ids: string[]): Promise<number> {
  for (const id of ids) await confirmPaymentAsAdmin(actor, id);
  return ids.length;
}

// ---------------------------------------------------------------- status by hand (DR-64)

const PAYMENT_MOVES: Partial<Record<PaymentStatus, StatusMove[]>> = {
  PENDING: [
    { value: "SUCCEEDED", label: "Paid", text: "Only if the money is in the account. The package starts and the customer is told." },
    { value: "FAILED", label: "Failed", text: "The money never came. The order stays open, so the customer can still pay." },
  ],
  FAILED: [{ value: "PENDING", label: "Pending", text: "We wait for this money again." }],
  SUCCEEDED: [{ value: "REFUNDED", label: "Refunded", text: "Only after you sent the money back. The package is cancelled, its campaign stops and cashback not yet paid is dropped. This can't be undone." }],
};

export async function setPaymentState(actor: AdminActor, id: string, to: string): Promise<string> {
  const p = await prisma.payment.findFirst({ where: { id, ...notArchived() }, select: { status: true, orderId: true, order: { select: { status: true, cashback: { select: { status: true } } } } } });
  if (!p) throw notFound("We couldn't find that payment.");
  const move = PAYMENT_MOVES[p.status]?.find((m) => m.value === to);
  if (!move) throw conflict("This payment can't be set to that from where it is now.");
  if (to === "SUCCEEDED") {
    await confirmPaymentAsAdmin(actor, id);
    return "Payment confirmed · the package has started";
  }
  if (to === "PENDING" && p.order.status !== "PENDING_PAYMENT") throw conflict("Its order isn't waiting for payment any more.");
  if (to === "REFUNDED" && p.order.cashback?.status === "PAID") throw conflict("Cashback for this package was already paid out, so it can't be refunded in full.");
  return prisma.$transaction(async (tx) => {
    if (to === "PENDING" && (await tx.payment.findFirst({ where: { orderId: p.orderId, status: "PENDING" }, select: { id: true } }))) throw conflict("Another payment for this order is already pending.");
    const { count } = await tx.payment.updateMany({ where: { id, status: p.status }, data: { status: to as PaymentStatus } });
    if (!count) throw conflict("Someone changed this payment a moment ago. Reload the page and try again.");
    if (to === "REFUNDED") {
      await tx.order.update({ where: { id: p.orderId }, data: { status: "CANCELLED" } });
      await tx.cashback.deleteMany({ where: { orderId: p.orderId, status: "PENDING" } });
      await dropUnstarted(tx, p.orderId);
    }
    await audit(tx, { actorId: actor.id, action: "payment.updated", entity: "payment", entityId: id, before: { status: p.status }, after: { status: to }, summary: `Payment set to ${move.label}`, ip: actor.ip });
    return to === "REFUNDED" ? "Payment refunded · the package is cancelled" : `Payment set to ${move.label}`;
  });
}

/** The bank's reference is the only part of a payment staff type in. */
export async function editPaymentReference(actor: AdminActor, id: string, reference: string): Promise<void> {
  const ref = reference || null;
  await prisma.$transaction(async (tx) => {
    const before = await tx.payment.findUnique({ where: { id }, select: { providerRef: true } });
    if (!before) throw notFound("We couldn't find that payment.");
    if (ref && (await tx.payment.findFirst({ where: { providerRef: ref, id: { not: id } }, select: { id: true } }))) throw conflict("Another payment has this reference.", { reference: "Another payment has this reference." });
    await tx.payment.update({ where: { id }, data: { providerRef: ref } });
    await audit(tx, { actorId: actor.id, action: "payment.updated", entity: "payment", entityId: id, before, after: { providerRef: ref }, summary: "Changed a payment reference", ip: actor.ip });
  });
}

/**
 * Money that came in outside the app for an order still waiting (a transfer the customer told us
 * about, cash at the office). The order's pending transfer is made if it has none, gets the bank's
 * reference, and is confirmed, so the package starts like any other.
 */
export async function recordPayment(actor: AdminActor, orderId: string, reference: string): Promise<void> {
  const ref = reference.trim() || null;
  const paymentId = await prisma.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, ...notArchived() } });
    if (!o) throw badInput({ orderId: "Pick an order" });
    if (o.status !== "PENDING_PAYMENT") throw conflict("This order isn't waiting for payment.", { orderId: "Not waiting for payment" });
    await awaitTransfer(tx, o);
    const p = await tx.payment.findFirstOrThrow({ where: { orderId: o.id, provider: "BANK_TRANSFER", status: "PENDING" }, select: { id: true } });
    if (ref) {
      if (await tx.payment.findFirst({ where: { providerRef: ref, id: { not: p.id } }, select: { id: true } })) throw conflict("Another payment has this reference.", { reference: "Another payment has this reference." });
      await tx.payment.update({ where: { id: p.id }, data: { providerRef: ref } });
    }
    await audit(tx, { actorId: actor.id, action: "payment.recorded", entity: "payment", entityId: p.id, after: { orderId: o.id, providerRef: ref }, summary: "Recorded a payment made outside the app", ip: actor.ip });
    return p.id;
  });
  await confirmPaymentAsAdmin(actor, paymentId);
}

/** Orders still waiting for payment, for Record payment. */
export async function unpaidOrderOptions() {
  const rows = await prisma.order.findMany({
    where: { ...notArchived(), status: "PENDING_PAYMENT" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, pricePkr: true, packagePlan: { select: { name: true } }, listing: { select: { title: true } }, customer: CUSTOMER },
  });
  return rows.map((o) => ({ value: o.id, label: `${customerName(o.customer)} · ${o.packagePlan.name} · ${o.listing.title} · ${formatPkr(o.pricePkr)}` }));
}

/** For the numbers per filter. */
export const countPayments = (p: ListParams) => prisma.payment.count({ where: where(p) });

/** The edit page's values. */
export async function paymentForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.payment.findFirst({ where: { id, ...notArchived() }, select: { providerRef: true } });
  return r && { reference: r.providerRef ?? "" };
}
