import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type Row, type StatSet } from "@/lib/admin/resource";
import { formatPkr } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { INT_MAX, filterWhere, has, range, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, tabCounts } from "./lists";

/** Packages (ADMIN_BUILD 6.9): what customers can buy (config.package_plans). */

const FILTERS: FilterMap<Prisma.PackagePlanWhereInput> = {
  leads: (v) => when(range(v, INT_MAX), (leadCount) => ({ leadCount })),
  price: (v) => when(range(v), (pricePkr) => ({ pricePkr })),
  sold: (v) => yesNo<Prisma.PackagePlanWhereInput>(v, { orders: { some: {} } }, { orders: { none: {} } }),
};

const where = (p: ListParams, tab = p.tab): Prisma.PackagePlanWhereInput => ({
  AND: [
    archiveScope(tab),
    tab === "sale" ? { active: true } : tab === "hidden" ? { active: false } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ name: has(p.q) }, { tagline: has(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.PackagePlanOrderByWithRelationInput> = {
  name: (d) => ({ name: d }),
  leads: (d) => ({ leadCount: d }),
  price: (d) => ({ pricePkr: d }),
  sold: (d) => ({ orders: { _count: d } }),
  status: (d) => ({ active: d }),
};

const paid = { status: { in: ["ACTIVE", "COMPLETED", "EXPIRED"] } } satisfies Prisma.OrderWhereInput;

export async function listPackages(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.packagePlan.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { sortOrder: "asc" }, { leadCount: "asc" }),
      ...pageWindow(p, take),
      include: { _count: { select: { orders: { where: paid } } } },
    }),
    prisma.packagePlan.count({ where: where(p) }),
    tabCounts(["all", "sale", "hidden", "archived"], (t) => prisma.packagePlan.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("PK", r.id),
          name: r.name,
          tagline: r.tagline,
          leads: r.leadCount,
          price: Number(r.pricePkr),
          per: Math.round(Number(r.pricePkr) / Math.max(1, r.leadCount)),
          days: r.deliveryDays,
          sold: r._count.orders,
          status: r.active ? { label: "Active", tone: "ok" } : { label: "Blocked", tone: "warn" },
        },
        toggle: { on: r.active, confirm: { title: `Block ${r.name}?`, text: "Customers can't buy it until you set it to Active again. Orders already bought are not touched.", label: "Block" } },
        values: { name: r.name, tagline: r.tagline ?? "", leadCount: String(r.leadCount), pricePkr: String(r.pricePkr), status: r.active ? "sale" : "hidden" },
      }),
    ),
  };
}

export async function packageStats(): Promise<StatSet> {
  const n = (w: Prisma.PackagePlanWhereInput) => prisma.packagePlan.count({ where: { ...notArchived(), ...w } });
  const [all, soldOnce, on, off, sold, running, worth] = await Promise.all([
    n({}),
    n({ orders: { some: {} } }),
    n({ active: true }),
    n({ active: false }),
    prisma.order.count({ where: paid }),
    prisma.order.count({ where: { status: "ACTIVE" } }),
    prisma.order.aggregate({ where: paid, _sum: { pricePkr: true } }),
  ]);
  return {
    total: { label: "Total packages", value: all, icon: "box" },
    types: [
      { label: "Bought before", value: soldOnce, icon: "tag", tone: "acc" },
      { label: "Never bought", value: all - soldOnce, icon: "box" },
    ],
    ends: onOff(on, off),
    more: [
      { label: "Orders so far", value: sold, icon: "card" },
      { label: "Running now", value: running, icon: "clock", tone: "info" },
      { label: "Worth sold", value: formatPkr(worth._sum.pricePkr ?? BigInt(0)), icon: "cash" },
    ],
  };
}

/** On sale or Hidden. */
export async function setPackagesOnSale(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.packagePlan.updateMany({ where: { id: { in: ids }, active: !on }, data: { active: on } });
    if (count) await audit(tx, { actorId: actor.id, action: "package.updated", entity: "packagePlan", entityId: ids.length === 1 ? ids[0] : null, after: { ids, active: on }, summary: `${on ? "Put on sale" : "Hid"} ${count === 1 ? "a package" : `${count} packages`}`, ip: actor.ip });
    return count;
  });
}

export type PackageInput = { id?: string; name: string; tagline?: string; leadCount: number; deliveryDays: number; pricePkr: number; status: "sale" | "hidden" };

export async function savePackage(actor: AdminActor, input: PackageInput): Promise<{ created: boolean }> {
  const data = { name: input.name, tagline: input.tagline || null, leadCount: input.leadCount, deliveryDays: input.deliveryDays, pricePkr: BigInt(input.pricePkr), active: input.status === "sale" };
  const logged = { ...data, pricePkr: input.pricePkr };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      if (!(await tx.packagePlan.findUnique({ where: { id: input.id }, select: { id: true } }))) throw notFound("We couldn't find that package.");
      // orders keep their own price and lead count, so editing a plan never changes what was sold
      await tx.packagePlan.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "package.updated", entity: "packagePlan", entityId: input.id, after: logged, summary: `Edited package ${input.name}`, ip: actor.ip });
      return { created: false };
    }
    const last = await tx.packagePlan.aggregate({ _max: { sortOrder: true } });
    const row = await tx.packagePlan.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
    await audit(tx, { actorId: actor.id, action: "package.created", entity: "packagePlan", entityId: row.id, after: logged, summary: `Added package ${input.name}`, ip: actor.ip });
    return { created: true };
  });
}

/** For the numbers per filter. */
export const countPackages = (p: ListParams) => prisma.packagePlan.count({ where: where(p) });

/** The edit page's values. */
export async function packageForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.packagePlan.findFirst({ where: { id, ...notArchived() } });
  return r && { name: r.name, tagline: r.tagline ?? "", leadCount: String(r.leadCount), pricePkr: String(r.pricePkr), deliveryDays: String(r.deliveryDays), status: r.active ? "sale" : "hidden" };
}
