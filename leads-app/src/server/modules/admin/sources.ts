import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDateTime } from "@/lib/format";
import { parseSort } from "@/lib/sort";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { portalHealth, type PortalHealth } from "./crawlers";
import { range } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, weekAgo } from "./lists";
import { startOfToday } from "./periods";

/**
 * Crawler sources (ADMIN_BUILD 6.8): the property portals in config.portals. "Run now" queues a
 * manual crawl for the Celery dispatcher (ops.job_requests); Off stops a portal being crawled.
 */

const HEALTH = { running: { label: "Running", tone: "ok" }, blocked: { label: "Failing", tone: "warn" }, off: { label: "Not crawled", tone: "neutral" } } as const;

const perMinute = (v: string | undefined) => (v ? range(v) : null);

export async function listSources(p: ListParams, take?: number): Promise<ListResult> {
  const health = await portalHealth();
  const [portals, today, all, runs] = await Promise.all([
    prisma.portal.findMany({ where: { archivedAt: null }, select: { id: true, slug: true, name: true, active: true, requestsPerMinute: true, regionMaps: { where: { active: true }, select: { region: { select: { name: true } } } } } }),
    prisma.masterListing.groupBy({ by: ["platform"], where: { scrapedAt: { gte: startOfToday() } }, _count: { _all: true } }),
    prisma.masterListing.groupBy({ by: ["platform"], where: { archivedAt: null }, _count: { _all: true } }),
    prisma.crawlRunPortal.findMany({ where: { status: { not: "running" } }, distinct: ["platform"], orderBy: [{ platform: "asc" }, { startedAt: { sort: "desc", nulls: "last" } }], select: { platform: true, itemsSeen: true, itemsRejected: true, errors: true } }),
  ]);
  const q = p.q.toLowerCase();
  const rpm = perMinute(p.f.speed);
  // a handful of portals, and their health is worked out from their last crawl: filtered here
  const found = portals
    .map((portal) => ({ portal, h: health.find((x) => x.slug === portal.slug), run: runs.find((r) => r.platform === portal.slug) }))
    .filter(({ portal, h }) => h && (!q || portal.name.toLowerCase().includes(q) || shortRef("SR", portal.id).toLowerCase().includes(q)) && (!rpm || (portal.requestsPerMinute >= (rpm.gte ?? 0) && portal.requestsPerMinute <= (rpm.lte ?? Infinity))));
  const inTab = (tab: string) => found.filter(({ h }) => !["running", "blocked", "off"].includes(tab) || h!.health === tab);
  const sort = parseSort(p.sort, ["name", "records", "total", "speed"]);
  const count = (rows: { platform: string; _count: { _all: number } }[], slug: string) => rows.find((t) => t.platform === slug)?._count._all ?? 0;
  const rows = inTab(p.tab)
    .map(({ portal, h, run }) => {
      const seen = run?.itemsSeen ?? 0;
      const ok = seen ? Math.round(((seen - (run?.itemsRejected ?? 0)) / seen) * 100) : null;
      return { portal, h: h!, errors: run?.errors ?? null, ok, records: count(today, portal.slug), total: count(all, portal.slug) };
    })
    .sort((a, b) => {
      const by = sort?.key === "records" ? a.records - b.records : sort?.key === "total" ? a.total - b.total : sort?.key === "speed" ? a.portal.requestsPerMinute - b.portal.requestsPerMinute : a.portal.name.localeCompare(b.portal.name);
      return sort?.dir === "desc" ? -by : by;
    });
  const { skip, take: size } = pageWindow(p, take);
  return {
    total: rows.length,
    counts: Object.fromEntries(["all", "running", "blocked", "off"].map((t) => [t, inTab(t).length])),
    rows: rows.slice(skip, skip + size).map(
      ({ portal, h, errors, ok, records, total }): Row => ({
        id: portal.id,
        cells: {
          id: shortRef("SR", portal.id),
          name: portal.name,
          cities: portal.regionMaps.map((m) => m.region.name).sort().join(", ") || null,
          records,
          total,
          success: ok === null ? null : `${ok}%`,
          errors: typeof errors === "number" ? errors : null,
          speed: portal.requestsPerMinute,
          last: h.lastRunAt ? formatDateTime(h.lastRunAt.toISOString()) : "Never",
          health: HEALTH[h.health],
          status: portal.active ? { label: "Active", tone: "ok" } : { label: "Blocked", tone: "warn" },
        },
        toggle: { on: portal.active, confirm: { title: `Block ${portal.name}?`, text: "Every crawl skips it until you set it to Active again.", label: "Block" } },
        action: portal.active ? {} : null,
        values: { name: portal.name, status: portal.active ? "on" : "off", requestsPerMinute: String(portal.requestsPerMinute) },
      }),
    ),
  };
}

export async function sourceStats(): Promise<StatSet> {
  const [health, today, week, total, active] = await Promise.all([
    portalHealth(),
    prisma.masterListing.count({ where: { scrapedAt: { gte: startOfToday() } } }),
    prisma.masterListing.count({ where: { firstSeenAt: { gte: weekAgo() } } }),
    prisma.masterListing.count({ where: notArchived() }),
    prisma.masterListing.count({ where: { ...notArchived(), status: "active" } }),
  ]);
  const n = (h: PortalHealth) => health.filter((x) => x.health === h).length;
  return {
    total: { label: "Total portals", value: health.length, icon: "globe" },
    types: [
      { label: "Last crawl worked", value: n("running"), icon: "check", tone: "ok" },
      { label: "Last crawl failed", value: n("blocked"), icon: "alert", tone: "warn" },
      { label: "Not crawled", value: n("off"), icon: "x" },
    ],
    ends: onOff(health.length - n("off"), n("off")),
    more: [
      { label: "Records today", value: today, icon: "cal", tone: "info" },
      { label: "New this week", value: week, icon: "spark" },
      { label: "Records in all", value: total, icon: "layers" },
      { label: "Still on sale", value: active, icon: "house" },
    ],
  };
}

export async function setSourcesOn(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.portal.updateMany({ where: { id: { in: ids }, active: !on }, data: { active: on } });
    if (count) await audit(tx, { actorId: actor.id, action: "source.updated", entity: "portal", entityId: ids.length === 1 ? ids[0] : null, after: { ids, active: on }, summary: `Turned ${on ? "on" : "off"} ${count === 1 ? "a source" : `${count} sources`}`, ip: actor.ip });
    return count;
  });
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

/** The edit page's values. */
export async function sourceForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.portal.findFirst({ where: { id, ...notArchived() } });
  return r && { name: r.name, status: r.active ? "on" : "off", requestsPerMinute: String(r.requestsPerMinute) };
}
