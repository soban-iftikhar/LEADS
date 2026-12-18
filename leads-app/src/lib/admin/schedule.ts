/** Crawl schedule repeat rules and their next run, in Karachi time (UTC+5, no daylight saving). */

export const REPEATS = [
  { value: "EVERY_2H", label: "Every 2 h", hours: 2 },
  { value: "EVERY_3H", label: "Every 3 h", hours: 3 },
  { value: "EVERY_6H", label: "Every 6 h", hours: 6 },
  { value: "DAILY_3AM", label: "Daily 3 am", hours: 24 },
] as const;
export type Repeat = (typeof REPEATS)[number]["value"];

const HOUR_MS = 3_600_000;
const TZ_MS = 5 * HOUR_MS;

/**
 * The next run strictly after `now`. Hourly rules run on the hour, on multiples of their step
 * from Karachi midnight (2 h: 00:00, 02:00 …); the daily one at 03:00.
 */
export function nextRun(repeat: Repeat, now: Date = new Date()): Date {
  const local = now.getTime() + TZ_MS;
  const dayStart = Math.floor(local / (24 * HOUR_MS)) * 24 * HOUR_MS;
  if (repeat === "DAILY_3AM") {
    const today = dayStart + 3 * HOUR_MS;
    return new Date((local < today ? today : today + 24 * HOUR_MS) - TZ_MS);
  }
  const step = (REPEATS.find((r) => r.value === repeat)?.hours ?? 6) * HOUR_MS;
  const next = dayStart + (Math.floor((local - dayStart) / step) + 1) * step;
  return new Date(next - TZ_MS);
}

/**
 * Property types a crawl can ask for (DR-61), as the spiders name them, and the sources that list each
 * (python-service leads_scraper/spiders, CATEGORY_MAP). A source without the type collects nothing.
 */
export const CRAWL_TYPES = [
  { value: "house", label: "Houses", sources: "all sources" },
  { value: "flat", label: "Flats", sources: "all sources" },
  { value: "portion", label: "Portions", sources: "OLX, Graana" },
  { value: "room", label: "Rooms", sources: "Graana" },
  { value: "farmhouse", label: "Farm houses", sources: "iLaan, Graana" },
  { value: "penthouse", label: "Penthouses", sources: "Graana" },
  { value: "residential_plot", label: "Residential plots", sources: "iLaan, OLX, Zameen" },
  { value: "commercial_plot", label: "Commercial plots", sources: "iLaan, OLX, Zameen" },
  { value: "shop", label: "Shops", sources: "OLX, Zameen" },
  { value: "office", label: "Offices", sources: "OLX, Zameen" },
  { value: "building", label: "Buildings", sources: "OLX" },
  { value: "warehouse", label: "Warehouses", sources: "Zameen" },
  { value: "factory", label: "Factories", sources: "Zameen" },
] as const;
export type CrawlType = (typeof CRAWL_TYPES)[number]["value"];

/** How far back a crawl reads: only recent ads, or every page until the listing cap. */
export const WINDOWS = [
  { value: "24", label: "Ads from the last 24 hours" },
  { value: "168", label: "Ads from the last 7 days" },
  { value: "all", label: "Every page (stops at the listing cap)" },
] as const;

export type CrawlOptions = { city: string | null; category: string | null; purpose: string | null; maxListings: number | null; windowHours: number | null };

/** One line for lists and the live crawl: "Islamabad · Houses · for sale · up to 200 · last 24 h". */
export function crawlSummary(o: CrawlOptions): string {
  return [
    o.city ?? "Every city",
    CRAWL_TYPES.find((t) => t.value === o.category)?.label ?? "every type",
    o.purpose === "sale" ? "for sale" : o.purpose === "rent" ? "for rent" : null,
    o.maxListings ? `up to ${o.maxListings} per source` : null,
    o.windowHours === null ? "every page" : o.windowHours === 168 ? "last 7 days" : `last ${o.windowHours} h`,
  ]
    .filter(Boolean)
    .join(" · ");
}
