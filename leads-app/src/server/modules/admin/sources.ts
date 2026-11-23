import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { formatRelative } from "@/lib/format";
import { prisma } from "@/server/db";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { portalHealth } from "./crawlers";
import type { AdminActor } from "./guard";
import { startOfToday } from "./periods";

/**
 * Crawler sources (ADMIN_BUILD 6.8): the property portals in config.portals. "Run now" queues a
 * manual crawl for the Celery dispatcher (ops.job_requests); Off stops a portal being crawled.
 */

const HEALTH = { running: { label: "Running", tone: "ok" }, blocked: { label: "Blocked", tone: "warn" }, off: { label: "Off", tone: "neutral" } } as const;

export async function listSources(p: ListParams, take?: number): Promise<ListResult> {
  const health = await portalHealth();
  const visible = health.filter((h) => (p.tab === "all" || h.health === p.tab) && (!p.q || h.name.toLowerCase().includes(p.q.toLowerCase())));
  const page = visible.slice(pageWindow(p.page, take).skip, pageWindow(p.page, take).skip + pageWindow(p.page, take).take);
  const slugs = page.map((h) => h.slug);
  const [portals, today, runs] = await Promise.all([
    prisma.portal.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, name: true, active: true, requestsPerMinute: true } }),
    prisma.masterListing.groupBy({ by: ["platform"], where: { platform: { in: slugs }, scrapedAt: { gte: startOfToday() } }, _count: { _all: true } }),
    prisma.crawlRunPortal.findMany({ where: { platform: { in: slugs }, status: { not: "running" } }, distinct: ["platform"], orderBy: [{ platform: "asc" }, { startedAt: { sort: "desc", nulls: "last" } }], select: { platform: true, itemsSeen: true, itemsRejected: true, errors: true } }),
  ]);
  return {
    total: visible.length,
    counts: { all: health.length, running: health.filter((h) => h.health === "running").length, blocked: health.filter((h) => h.health === "blocked").length, off: health.filter((h) => h.health === "off").length },
    rows: page.flatMap((h): Row[] => {
      const portal = portals.find((x) => x.slug === h.slug);
      if (!portal) return [];
      const run = runs.find((r) => r.platform === h.slug);
      const seen = run?.itemsSeen ?? 0;
      const ok = seen ? Math.round(((seen - (run?.itemsRejected ?? 0)) / seen) * 100) : null;
      return [
        {
          id: portal.id,
          cells: {
            portal: { a: portal.name, b: `Spider · ${portal.requestsPerMinute} requests / min` },
            records: today.find((t) => t.platform === h.slug)?._count._all ?? 0,
            success: ok === null ? null : `${ok}%`,
            last: h.lastRunAt ? formatRelative(h.lastRunAt.toISOString()) : "never",
            status: HEALTH[h.health],
          },
          action: h.health === "off" ? null : { label: "Run now" },
          values: { name: portal.name, status: portal.active ? "on" : "off", requestsPerMinute: String(portal.requestsPerMinute) },
        },
      ];
    }),
  };
}

export async function sourceKpis() {
  const [health, today] = await Promise.all([portalHealth(), prisma.masterListing.count({ where: { scrapedAt: { gte: startOfToday() } } })]);
  return { today, running: health.filter((h) => h.health === "running").length, blocked: health.filter((h) => h.health === "blocked").length };
}

/** Queue one manual crawl; the dispatcher (python-service/leads/jobs) starts it within seconds. */
export async function runNow(actor: AdminActor, ids: string[]): Promise<number> {
  const portals = await prisma.portal.findMany({ where: { id: { in: ids }, active: true }, select: { slug: true, name: true } });
  if (!portals.length) return 0;
  // one pending manual crawl at a time: a second click within the minute is the same job
  const minute = new Date().toISOString().slice(0, 16);
  await prisma.$transaction(async (tx) => {
    await tx.jobRequest.upsert({
      where: { dedupeKey: `crawl-manual:${minute}` },
      create: { type: "CRAWL_MANUAL", payload: { portals: portals.map((p) => p.slug), requestedFrom: "admin" }, requestedById: actor.id, dedupeKey: `crawl-manual:${minute}` },
      update: {},
    });
    await audit(tx, { actorId: actor.id, action: "crawl.requested", entity: "portal", entityId: ids.length === 1 ? ids[0] : null, summary: `Started a crawl · ${portals.map((p) => p.name).join(", ")}`, ip: actor.ip });
  });
  return portals.length;
}

export type SourceInput = { id?: string; name: string; status: "on" | "off"; requestsPerMinute: number };

export async function saveSource(actor: AdminActor, input: SourceInput & { id: string }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const before = await tx.portal.findUnique({ where: { id: input.id }, select: { name: true, active: true, requestsPerMinute: true } });
    if (!before) throw notFound("We couldn't find that source.");
    const data: Prisma.PortalUpdateInput = { name: input.name, active: input.status === "on", requestsPerMinute: input.requestsPerMinute };
    await tx.portal.update({ where: { id: input.id }, data });
    const verb = before.active && input.status === "off" ? "Turned off" : !before.active && input.status === "on" ? "Turned on" : "Edited";
    await audit(tx, { actorId: actor.id, action: "source.updated", entity: "portal", entityId: input.id, before, after: { name: input.name, active: input.status === "on", requestsPerMinute: input.requestsPerMinute }, summary: `${verb} ${input.name}`, ip: actor.ip });
  });
}
