import "server-only";
import { crawlSummary } from "@/lib/admin/schedule";
import { prisma } from "@/server/db";

/**
 * The latest crawl as it happens, for Crawlers > Sources. The spiders write their counters and the ads
 * they find every few seconds (python-service leads_scraper/pipelines.py), so polling this shows a run
 * moving. A crawl asked for from the panel but not yet picked up by the dispatcher shows as "starting".
 */

const FEED = 8;
const PORTAL: Record<string, string> = { zameen: "Zameen", olx: "OLX", graana: "Graana", ilaan: "iLaan" };

type RunOptions = { city?: string | null; category?: string | null; purpose?: string | null; max_listings?: number | null; window_hours?: number | null };

function optionsOf(raw: unknown) {
  const o = (raw ?? {}) as RunOptions;
  return { city: o.city ?? null, category: o.category ?? null, purpose: o.purpose ?? null, maxListings: o.max_listings ?? null, windowHours: o.window_hours ?? null };
}

export async function liveCrawl() {
  const [run, queued] = await Promise.all([
    prisma.crawlRun.findFirst({
      orderBy: { startedAt: "desc" },
      select: {
        id: true, startedAt: true, finishedAt: true, status: true, trigger: true, options: true,
        portals: { where: { status: { not: "skipped" } }, orderBy: { platform: "asc" }, select: { platform: true, status: true, startedAt: true, finishedAt: true, pagesFetched: true, itemsSeen: true, itemsNew: true, itemsUpdated: true, itemsRejected: true } },
      },
    }),
    prisma.jobRequest.findFirst({
      where: { type: "CRAWL_MANUAL", status: { in: ["PENDING", "RUNNING"] } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, payload: true },
    }),
  ]);

  const platforms = run?.portals.map((p) => p.platform) ?? [];
  const ads = run
    ? await prisma.masterListing.findMany({
        where: { platform: { in: platforms }, lastSeenAt: { gte: run.startedAt } },
        orderBy: { lastSeenAt: "desc" },
        take: FEED,
        select: { id: true, platform: true, title: true, pricePkr: true, purpose: true, locality: true, city: true, imageUrls: true, url: true, firstSeenAt: true, lastSeenAt: true },
      })
    : [];

  const requested = queued ? ((queued.payload as { portals?: string[] } | null)?.portals ?? []) : [];
  return {
    // asked for from the panel and newer than the latest run: the dispatcher hasn't started it yet
    starting: queued && (!run || queued.createdAt > run.startedAt) ? { since: queued.createdAt.toISOString(), portals: requested.length ? requested.map((p) => PORTAL[p] ?? p) : ["every source"] } : null,
    run: run && {
      id: run.id,
      // a run that ended with gaps or errors still shows as finished; the next run retries those pages
      status: run.status === "running" ? "running" : "success",
      trigger: run.trigger,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
      // what a schedule or Run now asked for; a plain Crawl now and the nightly run have no options
      what: run.options ? crawlSummary(optionsOf(run.options)) : null,
      cap: optionsOf(run.options).maxListings,
      portals: run.portals.map((p) => ({
        name: PORTAL[p.platform] ?? p.platform,
        status: p.status,
        pages: p.pagesFetched ?? 0,
        seen: p.itemsSeen ?? 0,
        fresh: p.itemsNew ?? 0,
        updated: p.itemsUpdated ?? 0,
        rejected: p.itemsRejected ?? 0,
      })),
    },
    ads: ads.map((a) => ({
      id: a.id,
      portal: PORTAL[a.platform] ?? a.platform,
      title: a.title,
      price: Number(a.pricePkr),
      rent: a.purpose === "rent",
      place: [a.locality, a.city].filter(Boolean).join(", "),
      photo: a.imageUrls[0] ?? null,
      url: a.url,
      // first seen in this run: an ad we didn't have before
      fresh: run ? a.firstSeenAt >= run.startedAt : false,
      at: a.lastSeenAt.toISOString(),
    })),
  };
}

export type LiveCrawl = Awaited<ReturnType<typeof liveCrawl>>;
