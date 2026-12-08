import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { nextRun, REPEATS, type Repeat } from "@/lib/admin/schedule";
import { formatDateTime } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/** Crawler schedules (ADMIN_BUILD 6.8): when crawls run by themselves. */

const where = (p: ListParams, tab = p.tab): Prisma.CrawlScheduleWhereInput => ({
  ...archiveScope(tab),
  ...(tab === "on" ? { active: true } : tab === "off" ? { active: false } : {}),
  ...(p.filter !== "all" ? { repeat: p.filter.toUpperCase() } : {}),
  ...(p.q ? { OR: [{ name: { contains: p.q, mode: "insensitive" } }, { target: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.CrawlScheduleOrderByWithRelationInput> = {
  schedule: (d) => ({ name: d }),
  next: (d) => ({ nextRunAt: { sort: d, nulls: "last" } }),
};

export async function listSchedules(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", "on", "off", "archived"];
  const [rows, total, portals, ...counts] = await Promise.all([
    prisma.crawlSchedule.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { name: "asc" }, { id: "asc" }), ...pageWindow(p.page, take) }),
    prisma.crawlSchedule.count({ where: where(p) }),
    prisma.portal.findMany({ select: { slug: true, name: true } }),
    ...tabs.map((t) => prisma.crawlSchedule.count({ where: where(p, t) })),
  ]);
  const name = (slug: string) => portals.find((x) => x.slug === slug)?.name ?? slug;
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          schedule: { a: r.name, b: r.portals.length ? r.portals.map(name).join(", ") : "All sources" },
          target: r.target,
          repeat: { label: REPEATS.find((x) => x.value === r.repeat)?.label ?? r.repeat, tone: "neutral" },
          next: r.active && r.nextRunAt ? formatDateTime(r.nextRunAt.toISOString()) : null,
          status: r.active ? { label: "On", tone: "ok" } : { label: "Off", tone: "neutral" },
        },
        values: { name: r.name, portals: r.portals.join(","), target: r.target, repeat: r.repeat, status: r.active ? "on" : "off" },
      }),
    ),
  };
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
