import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type Row, type StatSet } from "@/lib/admin/resource";
import { nextRun, REPEATS, type Repeat } from "@/lib/admin/schedule";
import { formatDateTime, formatDay } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { days, filterWhere, has, oneOf, refSearch, when, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, tabCounts } from "./lists";

/** Crawler schedules (ADMIN_BUILD 6.8): when crawls run by themselves. */

const FILTERS: FilterMap<Prisma.CrawlScheduleWhereInput> = {
  repeat: (v) => when(oneOf(v, REPEATS.map((r) => r.value)), (repeat) => ({ repeat })),
  source: (v) => ({ OR: [{ portals: { has: v } }, { portals: { isEmpty: true } }] }),
  next: (v) => when(days(v), (nextRunAt) => ({ nextRunAt })),
  added: (v) => when(days(v), (createdAt) => ({ createdAt })),
};

const where = (p: ListParams, tab = p.tab): Prisma.CrawlScheduleWhereInput => ({
  AND: [archiveScope(tab), tab === "on" ? { active: true } : tab === "off" ? { active: false } : {}, ...filterWhere(p, FILTERS), p.q ? { OR: [{ name: has(p.q) }, { target: has(p.q) }, ...refSearch(p.q)] } : {}],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.CrawlScheduleOrderByWithRelationInput> = {
  name: (d) => ({ name: d }),
  target: (d) => ({ target: d }),
  repeat: (d) => ({ repeat: d }),
  next: (d) => ({ nextRunAt: { sort: d, nulls: "last" } }),
  added: (d) => ({ createdAt: d }),
  status: (d) => ({ active: d }),
};

export async function listSchedules(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, portals, counts] = await Promise.all([
    prisma.crawlSchedule.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { name: "asc" }, { id: "asc" }), ...pageWindow(p, take) }),
    prisma.crawlSchedule.count({ where: where(p) }),
    prisma.portal.findMany({ select: { slug: true, name: true } }),
    tabCounts(["all", "on", "off", "archived"], (t) => prisma.crawlSchedule.count({ where: where(p, t) })),
  ]);
  const name = (slug: string) => portals.find((x) => x.slug === slug)?.name ?? slug;
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("SC", r.id),
          name: r.name,
          sources: r.portals.length ? r.portals.map(name).join(", ") : "All sources",
          target: r.target,
          repeat: REPEATS.find((x) => x.value === r.repeat)?.label ?? r.repeat,
          next: r.active && r.nextRunAt ? formatDateTime(r.nextRunAt.toISOString()) : null,
          added: formatDay(r.createdAt),
          status: r.active ? { label: "Active", tone: "ok" } : { label: "Blocked", tone: "warn" },
        },
        toggle: { on: r.active, confirm: { title: `Block ${r.name}?`, text: "It stops running by itself until you set it to Active again.", label: "Block" } },
        values: { name: r.name, portals: r.portals.join(","), target: r.target, repeat: r.repeat, status: r.active ? "on" : "off" },
      }),
    ),
  };
}

export async function scheduleStats(): Promise<StatSet> {
  const n = (w: Prisma.CrawlScheduleWhereInput) => prisma.crawlSchedule.count({ where: { ...notArchived(), ...w } });
  const [all, on, off, soonest, ...repeats] = await Promise.all([
    n({}),
    n({ active: true }),
    n({ active: false }),
    prisma.crawlSchedule.findFirst({ where: { ...notArchived(), active: true, nextRunAt: { not: null } }, orderBy: { nextRunAt: "asc" }, select: { nextRunAt: true } }),
    ...REPEATS.map((r) => n({ repeat: r.value })),
  ]);
  return {
    total: { label: "Total schedules", value: all, icon: "cal" },
    types: REPEATS.map((r, i) => ({ label: r.label, value: repeats[i]!, icon: "refresh" })),
    ends: onOff(on, off),
    more: [{ label: "Next run", value: soonest?.nextRunAt ? formatDateTime(soonest.nextRunAt.toISOString()) : "—", icon: "clock", tone: "info" }],
  };
}

/** On works out the next run again; Off clears it. */
export async function setSchedulesOn(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.crawlSchedule.findMany({ where: { id: { in: ids }, active: !on }, select: { id: true, name: true, repeat: true } });
    for (const r of rows) {
      await tx.crawlSchedule.update({ where: { id: r.id }, data: { active: on, nextRunAt: on ? nextRun(r.repeat as Repeat) : null } });
      await audit(tx, { actorId: actor.id, action: "schedule.updated", entity: "crawlSchedule", entityId: r.id, after: { active: on }, summary: `Turned ${on ? "on" : "off"} schedule ${r.name}`, ip: actor.ip });
    }
    return rows.length;
  });
}

export type ScheduleInput = { id?: string; name: string; portals: string; target: string; repeat: Repeat; status: "on" | "off" };

export async function saveSchedule(actor: AdminActor, input: ScheduleInput): Promise<{ created: boolean }> {
  const active = input.status === "on";
  const data = { name: input.name, portals: input.portals ? input.portals.split(",").filter(Boolean) : [], target: input.target, repeat: input.repeat, active, nextRunAt: active ? nextRun(input.repeat) : null };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      if (!(await tx.crawlSchedule.findUnique({ where: { id: input.id }, select: { id: true } }))) throw notFound("We couldn't find that schedule.");
      await tx.crawlSchedule.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "schedule.updated", entity: "crawlSchedule", entityId: input.id, after: { ...data, nextRunAt: data.nextRunAt?.toISOString() ?? null }, summary: `Edited schedule ${input.name}`, ip: actor.ip });
      return { created: false };
    }
    const row = await tx.crawlSchedule.create({ data });
    await audit(tx, { actorId: actor.id, action: "schedule.created", entity: "crawlSchedule", entityId: row.id, after: { name: input.name, repeat: input.repeat }, summary: `Added schedule ${input.name}`, ip: actor.ip });
    return { created: true };
  });
}

/** Sources choice for the form: all of them, or one portal. */
export async function sourceChoices() {
  const portals = await prisma.portal.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { slug: true, name: true } });
  return [{ value: "", label: "All sources" }, ...portals.map((p) => ({ value: p.slug, label: p.name }))];
}

/** For the numbers per filter. */
export const countSchedules = (p: ListParams) => prisma.crawlSchedule.count({ where: where(p) });
