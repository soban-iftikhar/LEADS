import "server-only";
import type { PaymentStatus, Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { formatDate } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { confirmPaymentAsAdmin } from "./service";
import type { AdminActor } from "./guard";

/** Payments (ADMIN_BUILD 6.7): money in. Bank transfers are confirmed here by hand. */

const STATUS: Record<PaymentStatus, { label: string; tone: PillTone }> = {
  SUCCEEDED: { label: "Paid", tone: "ok" },
  PENDING: { label: "Pending", tone: "info" },
  FAILED: { label: "Failed", tone: "warn" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};
const METHOD: Record<string, string> = { BANK_TRANSFER: "Bank transfer", JAZZCASH: "JazzCash", EASYPAISA: "Easypaisa", CARD: "Card" };
const TABS: Record<string, PaymentStatus> = { paid: "SUCCEEDED", pending: "PENDING", failed: "FAILED", refunded: "REFUNDED" };

const where = (p: ListParams, tab = p.tab): Prisma.PaymentWhereInput => ({
  ...archiveScope(tab),
  ...(TABS[tab] ? { status: TABS[tab] } : {}),
  ...(p.filter !== "all" ? { provider: p.filter.toUpperCase() } : {}),
  ...(p.q
    ? {
        OR: [
          { providerRef: { contains: p.q, mode: "insensitive" } },
          { order: { customer: { customer: { displayName: { contains: p.q, mode: "insensitive" } } } } },
          { order: { listing: { title: { contains: p.q, mode: "insensitive" } } } },
        ],
      }
    : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.PaymentOrderByWithRelationInput> = {
  customer: (d) => ({ order: { customer: { customer: { displayName: d } } } }),
  amount: (d) => ({ amountPkr: d }),
  date: (d) => ({ createdAt: d }),
};

export async function listPayments(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", ...Object.keys(TABS), "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.payment.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        provider: true,
        providerRef: true,
        amountPkr: true,
        status: true,
        createdAt: true,
        archivedAt: true,
        order: { select: { status: true, packagePlan: { select: { name: true } }, listing: { select: { title: true } }, customer: { select: { email: true, customer: { select: { displayName: true } } } } } },
      },
    }),
    prisma.payment.count({ where: where(p) }),
    ...tabs.map((t) => prisma.payment.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          customer: { a: r.order.customer.customer?.displayName ?? r.order.customer.email, b: `${r.order.packagePlan.name} · ${r.order.listing.title}` },
          amount: Number(r.amountPkr),
          method: { label: METHOD[r.provider] ?? r.provider, tone: "neutral" },
          date: formatDate(r.createdAt.toISOString()),
          status: STATUS[r.status],
        },
        // a transfer we have to check in the bank statement before the package starts
        action:
          r.status === "PENDING" && r.order.status === "PENDING_PAYMENT"
            ? { label: "Confirm", confirm: { title: "Confirm this payment?", text: `Only if the money is in the account${r.providerRef ? ` (reference ${r.providerRef})` : ""}. The package starts and the customer is told.`, label: "Confirm" } }
            : null,
      }),
    ),
  };
}

export async function paymentKpis() {
  const [paid, pending, cashback] = await Promise.all([
    prisma.payment.aggregate({ where: { ...notArchived(), status: "SUCCEEDED" }, _sum: { amountPkr: true } }),
    prisma.payment.count({ where: { ...notArchived(), status: "PENDING" } }),
    prisma.cashback.count({ where: { status: "PENDING" } }),
  ]);
  return { collected: Number(paid._sum.amountPkr ?? 0), pending, cashback };
}

/** Methods present in the data, for the filter. */
export async function methodOptions() {
  const rows = await prisma.payment.findMany({ distinct: ["provider"], select: { provider: true }, orderBy: { provider: "asc" } });
  return rows.map((r) => ({ value: r.provider.toLowerCase(), label: METHOD[r.provider] ?? r.provider }));
}

export async function confirmPayments(actor: AdminActor, ids: string[]): Promise<number> {
  let n = 0;
  for (const id of ids) {
    await confirmPaymentAsAdmin(actor, id);
    n++;
  }
  return n;
}
