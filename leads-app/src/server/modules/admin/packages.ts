import "server-only";
import { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/** Packages (ADMIN_BUILD 6.9): what customers can buy (config.package_plans). */

const where = (p: ListParams, tab = p.tab): Prisma.PackagePlanWhereInput => ({
  ...archiveScope(tab),
  ...(tab === "sale" ? { active: true } : tab === "hidden" ? { active: false } : {}),
  ...(p.q ? { OR: [{ name: { contains: p.q, mode: "insensitive" } }, { tagline: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.PackagePlanOrderByWithRelationInput> = {
  package: (d) => ({ name: d }),
  leads: (d) => ({ leadCount: d }),
  price: (d) => ({ pricePkr: d }),
};

type PlanRow = { id: string; name: string; tagline: string | null; lead_count: number; price_pkr: bigint; per_lead: number; active: boolean; delivery_days: number; archived_at: Date | null };

export async function listPackages(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", "sale", "hidden", "archived"];
  const [plans, total, ...counts] = await Promise.all([
    prisma.packagePlan.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { sortOrder: "asc" }, { leadCount: "asc" }), ...pageWindow(p.page, take), select: { id: true } }),
    prisma.packagePlan.count({ where: where(p) }),
    ...tabs.map((t) => prisma.packagePlan.count({ where: where(p, t) })),
  ]);
  const ids = plans.map((x) => x.id);
  // price per lead is worked out by the database, rounded to the rupee
  const rows = ids.length
    ? await prisma.$queryRaw<PlanRow[]>(Prisma.sql`
        SELECT id, name, tagline, lead_count, price_pkr, round(price_pkr::numeric / NULLIF(lead_count, 0))::float8 AS per_lead, active, delivery_days, archived_at
        FROM config.package_plans WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`)
    : [];
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: ids.flatMap((id): Row[] => {
      const r = rows.find((x) => x.id === id);
      if (!r) return [];
      return [
        {
          id: r.id,
          archived: !!r.archived_at,
          cells: {
            package: { a: r.name, b: r.tagline ?? `${r.delivery_days}-day delivery` },
            leads: r.lead_count,
            price: Number(r.price_pkr),
            per: r.per_lead,
            status: r.active ? { label: "On sale", tone: "ok" } : { label: "Hidden", tone: "neutral" },
          },
          values: { name: r.name, tagline: r.tagline ?? "", leadCount: String(r.lead_count), pricePkr: String(r.price_pkr), status: r.active ? "sale" : "hidden" },
        },
      ];
    }),
  };
}

export type PackageInput = { id?: string; name: string; tagline?: string; leadCount: number; pricePkr: number; status: "sale" | "hidden" };

export async function savePackage(actor: AdminActor, input: PackageInput): Promise<{ created: boolean }> {
  const data = { name: input.name, tagline: input.tagline || null, leadCount: input.leadCount, pricePkr: BigInt(input.pricePkr), active: input.status === "sale" };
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
