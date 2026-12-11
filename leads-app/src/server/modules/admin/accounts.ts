import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { setSuspended } from "./service";
import type { AdminActor } from "./guard";

/**
 * Customer accounts (ADMIN_BUILD 6.7): agencies and owners who buy leads. Never deleted or
 * archived from here: suspend stops sign-in and lead delivery, reactivate undoes it.
 */

const customers: Prisma.UserWhereInput = { kind: { in: ["OWNER", "AGENT", "AGENCY"] }, status: { not: "DELETED" } };

const where = (p: ListParams, tab = p.tab): Prisma.UserWhereInput => ({
  ...customers,
  ...(tab === "active" ? { status: "ACTIVE" } : tab === "suspended" ? { status: "SUSPENDED" } : {}),
  ...(p.filter === "agency" ? { kind: "AGENCY" } : p.filter === "agent" ? { kind: "AGENT" } : p.filter === "owner" ? { kind: "OWNER" } : {}),
  ...(p.q ? { OR: [{ fullName: { contains: p.q, mode: "insensitive" } }, { email: { contains: p.q, mode: "insensitive" } }, { customer: { displayName: { contains: p.q, mode: "insensitive" } } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  customer: (d) => ({ customer: { displayName: d } }),
  listings: (d) => ({ listings: { _count: d } }),
  leads: (d) => ({ leads: { _count: d } }),
};

export async function listAccounts(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", "active", "suspended"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.user.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        email: true,
        fullName: true,
        kind: true,
        status: true,
        customer: { select: { displayName: true, region: { select: { name: true } } } },
        _count: { select: { listings: { where: { archivedAt: null, status: { not: "DRAFT" } } }, leads: { where: { archivedAt: null } } } },
      },
    }),
    prisma.user.count({ where: where(p) }),
    ...tabs.map((t) => prisma.user.count({ where: where(p, t) })),
  ]);
  const paid = await prisma.order.findMany({ where: { customerId: { in: rows.map((r) => r.id) } }, select: { customerId: true, payments: { where: { status: "SUCCEEDED" }, select: { amountPkr: true } } } });
  const spent = (id: string) => paid.filter((o) => o.customerId === id).reduce((a, o) => a + o.payments.reduce((b, x) => b + Number(x.amountPkr), 0), 0);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map((r): Row => {
      const name = r.customer?.displayName ?? r.fullName;
      const suspended = r.status === "SUSPENDED";
      return {
        id: r.id,
        cells: {
          customer: { a: name, b: [r.customer?.region?.name, r.email].filter(Boolean).join(" · ") },
          type: r.kind === "OWNER" ? { label: "Owner", tone: "neutral" } : { label: r.kind === "AGENT" ? "Agent" : "Agency", tone: "acc" },
          listings: r._count.listings,
          leads: r._count.leads,
          spent: spent(r.id),
          status: suspended ? { label: "Suspended", tone: "warn" } : { label: "Active", tone: "ok" },
        },
        action: suspended
          ? { label: "Reactivate" }
          : { label: "Suspend", confirm: { title: `Suspend ${name}?`, text: "They can't log in or get leads until you reactivate. Nothing is deleted.", label: "Suspend" } },
      };
    }),
  };
}

export async function accountKpis() {
  const [all, agencies, suspended] = await Promise.all([
    prisma.user.count({ where: customers }),
    prisma.user.count({ where: { ...customers, kind: { in: ["AGENT", "AGENCY"] } } }),
    prisma.user.count({ where: { ...customers, status: "SUSPENDED" } }),
  ]);
  return { all, agencies, suspended };
}

/** Suspend active accounts and reactivate suspended ones (the toggle on each row). */
export async function toggleSuspension(actor: AdminActor, ids: string[]): Promise<{ suspended: number; reactivated: number }> {
  const rows = await prisma.user.findMany({ where: { id: { in: ids }, ...customers }, select: { id: true, status: true } });
  let suspended = 0;
  let reactivated = 0;
  for (const u of rows) {
    const suspend = u.status === "ACTIVE";
    await setSuspended(actor, u.id, suspend);
    if (suspend) suspended++;
    else reactivated++;
  }
  return { suspended, reactivated };
}
