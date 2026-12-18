import "server-only";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";

export type PortalHealth = "running" | "blocked" | "off";

/** Each portal's state: switched off in config, or running. A failed run doesn't mark it; the next run retries it. */
export async function portalHealth(): Promise<{ slug: string; name: string; health: PortalHealth; lastRunAt: Date | null }[]> {
  const portals = await prisma.portal.findMany({ where: notArchived(), orderBy: { name: "asc" }, select: { slug: true, name: true, active: true } });
  const latest = await prisma.crawlRunPortal.findMany({
    where: { platform: { in: portals.map((p) => p.slug) } },
    distinct: ["platform"],
    orderBy: [{ platform: "asc" }, { startedAt: { sort: "desc", nulls: "last" } }],
    select: { platform: true, startedAt: true },
  });
  const last = new Map(latest.map((r) => [r.platform, r]));
  return portals.map((p) => {
    const r = last.get(p.slug);
    const health: PortalHealth = p.active ? "running" : "off";
    return { slug: p.slug, name: p.name, health, lastRunAt: r?.startedAt ?? null };
  });
}
