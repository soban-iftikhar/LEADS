import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { daysLeft, isBehind } from "@/lib/admin/orders";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";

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

const where = (p: ListParams, tab: string, behind: string[]): Prisma.OrderWhereInput => ({
  ...archiveScope(tab),
  ...(tab === "active" ? { status: "ACTIVE", id: { notIn: behind } } : {}),
  ...(tab === "behind" ? { id: { in: behind } } : {}),
  ...(tab === "unpaid" ? { status: "PENDING_PAYMENT" } : {}),
  ...(tab === "done" ? { status: { in: ["COMPLETED", "EXPIRED", "CANCELLED"] } } : {}),
  ...(p.filter !== "all" ? { packagePlanId: p.filter } : {}),
  ...(p.q ? { OR: [{ customer: { customer: { displayName: { contains: p.q, mode: "insensitive" } } } }, { listing: { title: { contains: p.q, mode: "insensitive" } } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.OrderOrderByWithRelationInput> = {
  customer: (d) => ({ customer: { customer: { displayName: d } } }),
  delivered: (d) => ({ deliveredCount: d }),
  left: (d) => ({ windowEndsAt: { sort: d, nulls: "last" } }),
};

export async function listOrders(p: ListParams, take?: number): Promise<ListResult> {
  const behind = await behindIds();
  const tabs = ["all", "active", "behind", "unpaid", "done", "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.order.findMany({
      where: where(p, p.tab, behind),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        status: true,
        archivedAt: true,
        ...window,
        packagePlan: { select: { name: true } },
        listing: { select: { title: true } },
        customer: { select: { email: true, customer: { select: { displayName: true } } } },
      },
    }),
    prisma.order.count({ where: where(p, p.tab, behind) }),
    ...tabs.map((t) => prisma.order.count({ where: where(p, t, behind) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          customer: { a: r.customer.customer?.displayName ?? r.customer.email, b: r.listing.title },
          plan: { label: r.packagePlan.name, tone: "acc" },
          delivered: { value: r.deliveredCount, max: r.leadCount },
          left: r.status === "ACTIVE" ? daysLeft(r.windowEndsAt) : null,
          status: r.status === "ACTIVE" && behind.includes(r.id) ? { label: "Behind", tone: "warn" } : STATUS[r.status],
        },
      }),
    ),
  };
}

/** Plan filter choices: config.package_plans. */
export async function planOptions() {
  const plans = await prisma.packagePlan.findMany({ orderBy: [{ sortOrder: "asc" }, { leadCount: "asc" }], select: { id: true, name: true } });
  return plans.map((p) => ({ value: p.id, label: p.name }));
}
