import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type Row, type StatSet } from "@/lib/admin/resource";
import { slugify } from "@/lib/slug";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { filterWhere, has, oneOf, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, tabCounts } from "./lists";

/**
 * Areas (ADMIN_BUILD 6.3): the localities we crawl and run campaigns in (config.localities).
 * New areas are added here, never in code (project rule 5). Price per marla is the latest
 * 10 Marla house snapshot; listings are active portal listings in the area.
 */

export const AREA_KINDS = { SECTOR: "Sector", SOCIETY: "Society", AREA: "Area" } as const;
export type AreaKind = keyof typeof AREA_KINDS;

const onSale = { status: "active", archivedAt: null } satisfies Prisma.MasterListingWhereInput;

const FILTERS: FilterMap<Prisma.LocalityWhereInput> = {
  city: (v) => ({ region: { slug: v } }),
  kind: (v) => when(oneOf(v, Object.keys(AREA_KINDS)), (kind) => ({ kind })),
  hasListings: (v) => yesNo<Prisma.LocalityWhereInput>(v, { masterListings: { some: onSale } }, { masterListings: { none: onSale } }),
};

const where = (p: ListParams, tab = p.tab): Prisma.LocalityWhereInput => ({
  AND: [
    archiveScope(tab),
    tab === "active" ? { active: true } : tab === "off" ? { active: false } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ name: has(p.q) }, { region: { name: has(p.q) } }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.LocalityOrderByWithRelationInput> = {
  area: (d) => ({ name: d }),
  city: (d) => ({ region: { name: d } }),
  kind: (d) => ({ kind: d }),
  listings: (d) => ({ masterListings: { _count: d } }),
  ours: (d) => ({ listings: { _count: d } }),
  status: (d) => ({ active: d }),
};

export async function listAreas(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.locality.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { name: "asc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        name: true,
        kind: true,
        active: true,
        archivedAt: true,
        regionId: true,
        region: { select: { name: true } },
        parent: { select: { name: true } },
        _count: { select: { masterListings: { where: onSale }, listings: { where: { status: "APPROVED", archivedAt: null } } } },
      },
    }),
    prisma.locality.count({ where: where(p) }),
    tabCounts(["all", "active", "off", "archived"], (t) => prisma.locality.count({ where: where(p, t) })),
  ]);
  const prices = await prisma.areaPriceSnapshot.findMany({
    where: { localityId: { in: rows.map((r) => r.id) }, category: "HOUSE", sizeBand: "10" },
    distinct: ["localityId"],
    orderBy: [{ localityId: "asc" }, { day: "desc" }],
    select: { localityId: true, medianPerMarla: true },
  });
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const price = prices.find((x) => x.localityId === r.id)?.medianPerMarla;
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("AR", r.id),
          area: r.name,
          city: r.region.name,
          kind: AREA_KINDS[r.kind as AreaKind] ?? r.kind,
          parent: r.parent?.name ?? null,
          price: price ? Number(price) : null,
          listings: r._count.masterListings,
          ours: r._count.listings,
          status: r.active ? { label: "Active", tone: "ok" } : { label: "Blocked", tone: "warn" },
        },
        toggle: { on: r.active, confirm: { title: `Block ${r.name}?`, text: "No crawling or campaigns here until you set it to Active again.", label: "Block" } },
        values: { name: r.name, regionId: r.regionId, kind: r.kind, status: r.active ? "active" : "off" },
      };
    }),
  };
}

export async function areaStats(): Promise<StatSet> {
  const n = (w: Prisma.LocalityWhereInput) => prisma.locality.count({ where: { ...notArchived(), ...w } });
  const [all, sectors, societies, areas, on, off, withListings] = await Promise.all([n({}), n({ kind: "SECTOR" }), n({ kind: "SOCIETY" }), n({ kind: "AREA" }), n({ active: true }), n({ active: false }), n({ masterListings: { some: onSale } })]);
  return {
    total: { label: "Total areas", value: all, icon: "map" },
    types: [
      { label: "Sectors", value: sectors, icon: "pin" },
      { label: "Societies", value: societies, icon: "house", tone: "acc" },
      { label: "Other areas", value: areas, icon: "plot" },
    ],
    ends: onOff(on, off),
    more: [{ label: "With listings", value: withListings, icon: "house" }],
  };
}

export async function setAreasActive(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.locality.updateMany({ where: { id: { in: ids }, active: !on }, data: { active: on } });
    if (count) await audit(tx, { actorId: actor.id, action: "area.updated", entity: "locality", entityId: ids.length === 1 ? ids[0] : null, after: { ids, active: on }, summary: `Turned ${on ? "on" : "off"} ${count === 1 ? "an area" : `${count} areas`}`, ip: actor.ip });
    return count;
  });
}

export type AreaInput = { id?: string; name: string; regionId: string; kind: AreaKind; status: "active" | "off" };

/** Add or edit an area. The slug follows the name and must be unique in its city. */
export async function saveArea(actor: AdminActor, input: AreaInput): Promise<{ created: boolean }> {
  const slug = slugify(input.name, "area");
  const clash = await prisma.locality.findFirst({ where: { regionId: input.regionId, slug, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) throw conflict("That city already has an area with this name.", { name: "That city already has an area with this name." });
  const data = { name: input.name, slug, regionId: input.regionId, kind: input.kind, active: input.status === "active" };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.locality.findUnique({ where: { id: input.id }, select: { name: true, kind: true, active: true } });
      if (!before) throw notFound("We couldn't find that area.");
      await tx.locality.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "area.updated", entity: "locality", entityId: input.id, before, after: data, summary: `Edited area ${input.name}`, ip: actor.ip });
      return { created: false };
    }
    const row = await tx.locality.create({ data: { ...data, aliases: [] } });
    await audit(tx, { actorId: actor.id, action: "area.created", entity: "locality", entityId: row.id, after: data, summary: `Added area ${input.name}`, ip: actor.ip });
    return { created: true };
  });
}

/** City choices for the form: config.regions. */
export async function regionOptions() {
  const rows = await prisma.region.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

/** For the numbers per filter. */
export const countAreas = (p: ListParams) => prisma.locality.count({ where: where(p) });

/** The edit page's values. */
export async function areaForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.locality.findFirst({ where: { id, ...notArchived() } });
  return r && { name: r.name, regionId: r.regionId, kind: r.kind, status: r.active ? "active" : "off" };
}
