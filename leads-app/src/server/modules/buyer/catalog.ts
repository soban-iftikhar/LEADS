import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { CATEGORIES, categoryBySlug, kindBySlug, kindOf, soldBySqft, type CategorySlug } from "@/features/buyer/catalog";
import { ageBucket, listingRef, marlaOf, ordinal, perMarlaText, perSqftText, priceLong, priceShort, sizeText, sizeWithSqft, type SizeFacts } from "@/features/buyer/format";
import { inArea, parseArea, type Filters, type Sort } from "@/features/buyer/query";
import type { Benchmark, CardListing, CategoryCount, City, DetailGroup, FeatureGroup, FooterData, NavData, PropertyDetail } from "@/features/buyer/types";
import { setting } from "@/server/modules/settings/service";

/**
 * The public buyer catalog (DESIGN_GUIDE 4, 6, 7). Only APPROVED listings are listed; SOLD and
 * PAUSED ones keep their page with a banner. Nothing here selects the seller's phone or email.
 */

export const PAGE_SIZE = 12;
const LIVE: Prisma.ListingWhereInput = { status: "APPROVED", archivedAt: null, pricePkr: { not: null } };
const LEGACY_DEFAULT: Record<string, string> = { HOUSE: "house", FLAT: "apartment", PLOT: "residential-plot", COMMERCIAL: "shop" };

const CARD = {
  id: true,
  slug: true,
  title: true,
  pricePkr: true,
  sizeValue: true,
  sizeUnit: true,
  sizeSqft: true,
  bedrooms: true,
  bathrooms: true,
  category: true,
  subType: true,
  isCorner: true,
  isParkFacing: true,
  isBoulevard: true,
  possession: true,
  furnishing: true,
  floor: true,
  lat: true,
  lng: true,
  publishedAt: true,
  locality: { select: { name: true, slug: true, lat: true, lng: true, parent: { select: { name: true, slug: true, lat: true, lng: true } } } },
  region: { select: { name: true, slug: true } },
  images: { select: { url: true }, orderBy: { position: "asc" as const }, take: 1 },
  documents: { select: { kind: true } },
} satisfies Prisma.ListingSelect;

type CardRow = Prisma.ListingGetPayload<{ select: typeof CARD }>;

const n = (d: { toString(): string } | null | undefined) => (d === null || d === undefined ? null : Number(d.toString()));
const sizeOf = (r: { sizeValue: unknown; sizeUnit: string; sizeSqft: unknown }): SizeFacts => ({
  sizeValue: n(r.sizeValue as { toString(): string } | null),
  sizeUnit: r.sizeUnit,
  sizeSqft: n(r.sizeSqft as { toString(): string } | null),
});

function coords(r: { lat: unknown; lng: unknown; locality: { lat: unknown; lng: unknown; parent: { lat: unknown; lng: unknown } | null } | null }) {
  const pick = (o: { lat: unknown; lng: unknown } | null | undefined) => (o && o.lat !== null && o.lng !== null ? { lat: Number(String(o.lat)), lng: Number(String(o.lng)) } : null);
  return pick(r) ?? pick(r.locality) ?? pick(r.locality?.parent) ?? { lat: null, lng: null };
}

const PAPER_TEXT: Record<string, string> = { REGISTRY: "Registry + intiqal", TRANSFER_LETTER: "Transfer letter", ALLOTMENT_LETTER: "Allotment letter" };

function papersText(docs: { kind: string }[], kind: string): string | null {
  const kinds = [...new Set(docs.map((d) => d.kind))];
  const best = ["REGISTRY", "TRANSFER_LETTER", "ALLOTMENT_LETTER"].find((k) => kinds.includes(k));
  if (best) return PAPER_TEXT[best]!;
  return kind === "plot-file" ? "File" : null;
}

function cardOf(r: CardRow): CardListing {
  const { kind, category } = kindOf(r);
  const price = Number(r.pricePkr ?? 0);
  const size = sizeOf(r);
  const features: CardListing["features"] = [];
  const sz = sizeText(size);
  if (sz) features.push({ icon: "size", text: sz });
  if (category.slug === "residential") {
    if (r.bedrooms) features.push({ icon: "bed", text: `${r.bedrooms} ${r.bedrooms === 1 ? "bed" : "beds"}` });
    if (r.bathrooms) features.push({ icon: "bath", text: `${r.bathrooms} ${r.bathrooms === 1 ? "bath" : "baths"}` });
  } else if (category.slug === "commercial") {
    if (r.floor !== null) features.push({ icon: "floor", text: r.floor === 0 ? "Ground floor" : `${ordinal(r.floor)} floor` });
    if (r.bathrooms) features.push({ icon: "bath", text: `${r.bathrooms} ${r.bathrooms === 1 ? "washroom" : "washrooms"}` });
  } else {
    const p = papersText(r.documents, kind.slug);
    if (p) features.push({ icon: "doc", text: p.replace(" + intiqal", "") });
    if (r.possession) features.push({ icon: "flag", text: "Possession" });
  }
  const flag = r.isCorner ? "Corner" : r.isParkFacing ? "Park facing" : r.isBoulevard ? "Boulevard" : null;
  if (flag && features.length < 4) features.push({ icon: "flag", text: flag });
  const at = coords(r);
  return {
    id: r.id,
    slug: r.slug,
    href: `/property/${r.slug}`,
    title: `${r.title}, ${r.locality?.name ?? r.region.name}`,
    price,
    priceText: priceLong(price),
    priceShort: priceShort(price),
    perUnit: soldBySqft(kind.slug) ? perSqftText(price, size) : perMarlaText(price, size),
    kind: kind.slug,
    kindLabel: kind.label,
    category: category.slug,
    locality: r.locality?.name ?? "",
    city: r.region.name,
    image: r.images[0]?.url ?? null,
    features: features.slice(0, 4),
    lat: at.lat,
    lng: at.lng,
  };
}

// ---------------------------------------------------------------- cities

export const buyerCities = cache(async (): Promise<City[]> => {
  return prisma.region.findMany({ where: { active: true }, select: { id: true, name: true, slug: true }, orderBy: { name: "asc" } });
});

export async function cityBySlug(slug: string): Promise<City | null> {
  return (await buyerCities()).find((c) => c.slug === slug) ?? null;
}

// ---------------------------------------------------------------- type filters

/** Listings saved before types existed have no sub_type: they count as their category's default type. */
function kindsWhere(slugs: string[]): Prisma.ListingWhereInput {
  const legacy = Object.entries(LEGACY_DEFAULT)
    .filter(([, kind]) => slugs.includes(kind))
    .map(([cat]) => cat);
  return { OR: [{ subType: { in: slugs } }, ...(legacy.length ? [{ subType: null, category: { in: legacy } }] : [])] };
}

function typeWhere(f: Partial<Pick<Filters, "type" | "kind">>): Prisma.ListingWhereInput | null {
  if (f.kind) return kindsWhere([f.kind]);
  const c = categoryBySlug(f.type);
  return c ? kindsWhere(c.kinds.map((k) => k.slug)) : null;
}

// ---------------------------------------------------------------- counts (header menus, chips, footer)

type Counts = Map<string, Map<string, number>>; // regionId -> kind -> n

const liveCounts = cache(async (): Promise<Counts> => {
  const rows = await prisma.listing.groupBy({ by: ["regionId", "subType", "category"], where: LIVE, _count: { _all: true } });
  const out: Counts = new Map();
  for (const r of rows) {
    const kind = kindOf(r).kind.slug;
    const m = out.get(r.regionId) ?? new Map<string, number>();
    m.set(kind, (m.get(kind) ?? 0) + r._count._all);
    out.set(r.regionId, m);
  }
  return out;
});

function categoryCounts(byKind: Map<string, number> | undefined): CategoryCount[] {
  return CATEGORIES.map((c) => {
    const kinds = c.kinds.map((k) => ({ slug: k.slug, label: k.label, plural: k.plural, count: byKind?.get(k.slug) ?? 0 }));
    return { slug: c.slug, label: c.label, title: c.title, sub: c.sub, count: kinds.reduce((s, k) => s + k.count, 0), kinds };
  });
}

export async function cityCounts(cityId: string): Promise<CategoryCount[]> {
  return categoryCounts((await liveCounts()).get(cityId));
}

export const navData = cache(async (): Promise<NavData> => {
  const [cities, counts] = await Promise.all([buyerCities(), liveCounts()]);
  const all = new Map<string, number>();
  for (const m of counts.values()) for (const [k, v] of m) all.set(k, (all.get(k) ?? 0) + v);
  return {
    cities,
    categories: categoryCounts(all).map((c) => ({
      ...c,
      kinds: c.kinds.map((k) => ({ ...k, byCity: cities.map((city) => ({ city, count: counts.get(city.id)?.get(k.slug) ?? 0 })) })),
    })),
  };
});

const SOCIAL_ORDER = ["Facebook", "Instagram", "LinkedIn", "TikTok", "X", "YouTube"];

export const footerData = cache(async (): Promise<FooterData> => {
  const [cities, counts, social, areaRows] = await Promise.all([
    buyerCities(),
    liveCounts(),
    setting("site.social"),
    prisma.listing.groupBy({ by: ["localityId"], where: { ...LIVE, localityId: { not: null } }, _count: { _all: true } }),
  ]);
  const ids = areaRows.map((a) => a.localityId!).filter(Boolean);
  const locs = await prisma.locality.findMany({ where: { id: { in: ids } }, select: { id: true, regionId: true, name: true, slug: true, parent: { select: { name: true, slug: true } } } });
  const byId = new Map(locs.map((l) => [l.id, l]));
  // top-level areas with live listings, per city, A to Z
  const areas = new Map<string, Map<string, { name: string; slug: string; count: number }>>();
  for (const row of areaRows) {
    const l = byId.get(row.localityId!);
    if (!l) continue;
    const top = l.parent ?? l;
    const m = areas.get(l.regionId) ?? new Map();
    const cur = m.get(top.slug) ?? { name: top.name, slug: top.slug, count: 0 };
    cur.count += row._count._all;
    m.set(top.slug, cur);
    areas.set(l.regionId, m);
  }
  return {
    cities: cities.map((city) => ({
      city,
      categories: categoryCounts(counts.get(city.id)),
      areas: [...(areas.get(city.id)?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    })),
    social: social.filter((s) => s.href).sort((a, b) => SOCIAL_ORDER.indexOf(a.name) - SOCIAL_ORDER.indexOf(b.name)),
  };
});

/** Totals for the About page, from the same counts the menus use. */
export async function siteTotals(): Promise<{ listings: number; areas: number; cities: number }> {
  const [nav, foot] = await Promise.all([navData(), footerData()]);
  return { listings: nav.categories.reduce((n, c) => n + c.count, 0), areas: foot.cities.reduce((n, c) => n + c.areas.length, 0), cities: nav.cities.length };
}

// ---------------------------------------------------------------- search

async function areaIds(cityId: string, slugs: string[]): Promise<string[] | null> {
  if (!slugs.length) return null;
  const rows = await prisma.locality.findMany({
    where: { regionId: cityId, active: true, OR: [{ slug: { in: slugs } }, { parent: { slug: { in: slugs } } }] },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

const PAPER_KIND = { registry: "REGISTRY", transfer: "TRANSFER_LETTER", allotment: "ALLOTMENT_LETTER" } as const;

async function searchWhere(cityId: string, f: Filters): Promise<Prisma.ListingWhereInput> {
  const and: Prisma.ListingWhereInput[] = [LIVE, { regionId: cityId }];
  const t = typeWhere(f);
  if (t) and.push(t);
  const ids = await areaIds(cityId, f.area);
  if (ids) and.push({ localityId: { in: ids } });
  if (f.min || f.max) and.push({ pricePkr: { ...(f.min ? { gte: BigInt(Math.round(f.min)) } : {}), ...(f.max ? { lte: BigInt(Math.round(f.max)) } : {}) } });
  if (f.size_min || f.size_max) {
    const unit = f.unit ?? "marla";
    if (unit === "sqft") and.push({ sizeSqft: { ...(f.size_min ? { gte: f.size_min } : {}), ...(f.size_max ? { lte: f.size_max } : {}) } });
    else {
      const k = unit === "kanal" ? 20 : 1;
      const lo = f.size_min ? f.size_min * k : undefined;
      const hi = f.size_max ? f.size_max * k : undefined;
      const range = (div: number) => ({ ...(lo ? { gte: lo / div } : {}), ...(hi ? { lte: hi / div } : {}) });
      and.push({ OR: [{ sizeUnit: "MARLA", sizeValue: range(1) }, { sizeUnit: "KANAL", sizeValue: range(20) }] });
    }
  }
  if (f.beds) and.push({ bedrooms: f.beds >= 5 ? { gte: 5 } : f.beds });
  if (f.baths) and.push({ bathrooms: f.baths >= 4 ? { gte: 4 } : f.baths });
  if (f.papers.length) {
    const or: Prisma.ListingWhereInput[] = [];
    const kinds = f.papers.filter((p): p is keyof typeof PAPER_KIND => p in PAPER_KIND).map((p) => PAPER_KIND[p]);
    if (kinds.length) or.push({ documents: { some: { kind: { in: kinds } } } });
    if (f.papers.includes("file")) or.push({ subType: "plot-file" });
    and.push({ OR: or });
  }
  if (f.approved.length) and.push({ approvedBy: { in: f.approved.map((a) => a.toUpperCase()) } });
  if (f.possession) and.push({ possession: true });
  if (f.inst) and.push({ installments: true });
  if (f.flags.includes("corner")) and.push({ isCorner: true });
  if (f.flags.includes("park-facing")) and.push({ isParkFacing: true });
  if (f.flags.includes("boulevard")) and.push({ isBoulevard: true });
  if (f.furnished.length) and.push({ furnishing: { in: f.furnished.map((x) => x.toUpperCase()) } });
  return { AND: and };
}

const ORDER: Record<Exclude<Sort, "ppm-asc">, Prisma.ListingOrderByWithRelationInput[]> = {
  new: [{ publishedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
  "price-asc": [{ pricePkr: "asc" }, { id: "asc" }],
  "price-desc": [{ pricePkr: "desc" }, { id: "asc" }],
  "size-desc": [{ sizeSqft: { sort: "desc", nulls: "last" } }, { id: "asc" }],
};

export type SearchResult = { items: CardListing[]; total: number; page: number; pages: number; points: CardListing[] | null };

/**
 * One page of results. Sorting by price per marla and drawn map areas need every match in memory
 * (no PostGIS); a city has a few thousand live listings at most, so that stays cheap.
 */
export async function searchListings(city: City, f: Filters): Promise<SearchResult> {
  const where = await searchWhere(city.id, f);
  const area = parseArea(f.within);
  const sort = f.sort ?? "new";
  const wantPoints = f.view === "map";

  if (sort === "ppm-asc" || area || wantPoints) {
    const rows = await prisma.listing.findMany({ where, select: CARD, orderBy: ORDER[sort === "ppm-asc" ? "new" : sort], take: 3000 });
    let cards = rows.map(cardOf);
    if (area) cards = cards.filter((c) => c.lat !== null && c.lng !== null && inArea(area, { lat: c.lat, lng: c.lng }));
    if (sort === "ppm-asc") {
      const ppm = (r: CardRow) => {
        const m = marlaOf(sizeOf(r));
        return m ? Number(r.pricePkr) / m : Number.POSITIVE_INFINITY;
      };
      const byId = new Map(rows.map((r) => [r.id, ppm(r)]));
      cards.sort((a, b) => byId.get(a.id)! - byId.get(b.id)!);
    }
    const pages = Math.max(1, Math.ceil(cards.length / PAGE_SIZE));
    const page = Math.min(f.page, pages);
    return { items: cards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: cards.length, page, pages, points: wantPoints ? cards.filter((c) => c.lat !== null) : null };
  }

  const total = await prisma.listing.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const rows = await prisma.listing.findMany({ where, select: CARD, orderBy: ORDER[sort], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });
  return { items: rows.map(cardOf), total, page, pages, points: null };
}

/** Areas of a city for the area filter, matched by name or alias, A to Z. */
export async function cityAreas(cityId: string): Promise<{ slug: string; name: string; parent: string | null; aliases: string[] }[]> {
  const rows = await prisma.locality.findMany({
    where: { regionId: cityId, active: true, archivedAt: null },
    select: { slug: true, name: true, aliases: true, parent: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  return rows.map((r) => ({ slug: r.slug, name: r.name, parent: r.parent?.name ?? null, aliases: r.aliases }));
}

// ---------------------------------------------------------------- home

export type HomeData = {
  city: City;
  total: number;
  areas: number;
  sections: (CategoryCount & { cards: CardListing[] })[];
  popular: { label: string; href: string; count: number }[];
  pins: CardListing[];
};

export async function homeData(city: City): Promise<HomeData> {
  const counts = await cityCounts(city.id);
  const sections = await Promise.all(
    counts.map(async (c) => {
      const rows = await prisma.listing.findMany({ where: { AND: [LIVE, { regionId: city.id }, typeWhere({ type: c.slug })!] }, select: CARD, orderBy: ORDER.new, take: 4 });
      return { ...c, cards: rows.map(cardOf) };
    }),
  );

  const byArea = await prisma.listing.groupBy({ by: ["localityId", "subType", "category"], where: { ...LIVE, regionId: city.id, localityId: { not: null } }, _count: { _all: true } });
  const locs = await prisma.locality.findMany({ where: { id: { in: byArea.map((a) => a.localityId!) } }, select: { id: true, name: true, slug: true, parent: { select: { name: true, slug: true } } } });
  const locById = new Map(locs.map((l) => [l.id, l.parent ?? l]));
  const pairs = new Map<string, { label: string; href: string; count: number }>();
  for (const a of byArea) {
    const top = locById.get(a.localityId!);
    if (!top) continue;
    const { kind, category } = kindOf(a);
    const key = `${kind.slug}|${top.slug}`;
    const cur = pairs.get(key) ?? { label: `${kind.plural} for sale in ${top.name}`, href: `/${city.slug}?type=${category.slug}&kind=${kind.slug}&area=${top.slug}`, count: 0 };
    cur.count += a._count._all;
    pairs.set(key, cur);
  }
  const popular = [...pairs.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 9);

  // hero: four recent homes in different areas sit on the yellow houses
  const recent = await prisma.listing.findMany({ where: { AND: [LIVE, { regionId: city.id }, typeWhere({ type: "residential" })!] }, select: CARD, orderBy: ORDER.new, take: 24 });
  const seen = new Set<string>();
  const pins: CardListing[] = [];
  for (const r of recent) {
    const top = r.locality?.parent?.slug ?? r.locality?.slug ?? "";
    if (seen.has(top)) continue;
    seen.add(top);
    pins.push(cardOf(r));
    if (pins.length === 4) break;
  }

  return { city, total: counts.reduce((s, c) => s + c.count, 0), areas: new Set(locs.map((l) => (l.parent ?? l).slug)).size, sections, popular, pins };
}

// ---------------------------------------------------------------- saved

export async function cardsByIds(ids: string[]): Promise<CardListing[]> {
  if (!ids.length) return [];
  const rows = await prisma.listing.findMany({ where: { id: { in: ids }, archivedAt: null, status: { in: ["APPROVED", "SOLD", "PAUSED"] } }, select: CARD });
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows.map(cardOf).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

// ---------------------------------------------------------------- property detail

const DETAIL = {
  ...CARD,
  description: true,
  addressText: true,
  amenities: true,
  status: true,
  soldAt: true,
  updatedAt: true,
  yearBuilt: true,
  storeys: true,
  totalFloors: true,
  approvedBy: true,
  installments: true,
  localityId: true,
  regionId: true,
  images: { select: { url: true }, orderBy: { position: "asc" as const } },
  region: { select: { id: true, name: true, slug: true } },
  customer: { select: { fullName: true, kind: true, customer: { select: { displayName: true } } } },
} satisfies Prisma.ListingSelect;

type DetailRow = Prisma.ListingGetPayload<{ select: typeof DETAIL }>;

const UTIL = /\b(gas|electric|iesco|water|bore|sewer|internet|fibre|fiber|solar)/i;
const NEAR = /\b(masjid|mosque|school|market|park|hospital|clinic|transport|metro|bus|university|college)/i;

const yn = (v: boolean | null | undefined) => (v === null || v === undefined ? "" : v ? "Yes" : "No");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Live, sold or paused listings have a page; anything else is not found. */
export const propertyBySlug = cache(async (slug: string): Promise<PropertyDetail | null> => {
  const r = await prisma.listing.findFirst({ where: { slug, archivedAt: null, status: { in: ["APPROVED", "SOLD", "PAUSED"] }, pricePkr: { not: null } }, select: DETAIL });
  if (!r) return null;
  return detailOf(r, await benchmarkFor(r));
});

function detailOf(r: DetailRow, benchmark: Benchmark | null): PropertyDetail {
  const card = cardOf(r as unknown as CardRow);
  const { kind, category } = kindOf(r);
  const size = sizeOf(r);
  const price = Number(r.pricePkr);
  const land = category.slug === "land";
  const built = !land;
  const locality = r.locality ? { name: r.locality.name, slug: r.locality.slug } : { name: r.region.name, slug: "" };
  const address = [r.addressText, locality.name, r.region.name].filter(Boolean).join(", ");
  const papers = papersText(r.documents, kind.slug);
  const ref = listingRef(r.id);
  const amen = r.amenities.map((a) => a.trim()).filter(Boolean);
  const utility = (re: RegExp) => amen.find((a) => re.test(a)) ?? "";
  const furnishing = { FURNISHED: "Furnished", SEMI: "Semi-furnished", UNFURNISHED: "Unfurnished" }[r.furnishing ?? ""] ?? "";
  const approvedBy = { CDA: "CDA", RDA: "RDA", NOC: "Society NOC" }[r.approvedBy ?? ""] ?? "";
  const storeys = r.floor !== null && soldBySqft(kind.slug) ? (r.floor === 0 ? "Ground floor" : `${ordinal(r.floor)}${r.totalFloors ? ` of ${r.totalFloors}` : ""}`) : r.storeys ? String(r.storeys) : "";
  const rows = (list: [string, string | number | null | undefined][]) => list.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([label, v]) => ({ label, value: String(v) }));

  const details: DetailGroup[] = [
    {
      title: "General",
      rows: rows([
        ["Listing no.", ref],
        ["Property type", `${category.label} · ${kind.label}`],
        ["Address", [r.addressText, locality.name].filter(Boolean).join(", ")],
        ["City", r.region.name],
        ["Area", sizeWithSqft(size)],
        ["Bedrooms", land ? null : r.bedrooms],
        ["Bathrooms", land ? null : r.bathrooms],
        ["Furnishing", land ? null : furnishing],
      ]),
    },
    built
      ? {
          title: "Building",
          rows: rows([
            ["Year built", r.yearBuilt],
            ["Building age", r.yearBuilt ? ageBucket(r.yearBuilt) : null],
            [soldBySqft(kind.slug) ? "Floor" : "Storeys", storeys],
            ["Gas", utility(/gas/i)],
            ["Electricity", utility(/electric|iesco/i)],
            ["Water", utility(/water|bore/i)],
          ]),
        }
      : {
          title: "Plot",
          rows: rows([
            ["Possession", yn(r.possession)],
            ["Corner", yn(r.isCorner)],
            ["Park facing", yn(r.isParkFacing)],
            ["Main boulevard", yn(r.isBoulevard)],
            ["Utilities in street", utility(UTIL) ? "Yes" : ""],
          ]),
        },
    {
      title: "Legal",
      rows: rows([
        ["Papers", papers],
        ["Approved by", approvedBy],
        ["Possession", built ? yn(r.possession) : null],
        ["Installments", r.installments === null ? null : r.installments ? "Available" : "No"],
      ]),
    },
  ].filter((g) => g.rows.length);

  const flags = [r.isCorner && "Corner", r.isParkFacing && "Park facing", r.isBoulevard && "Main boulevard", r.possession && "Possession ready", r.installments && "Installments available"].filter(Boolean) as string[];
  const features: FeatureGroup[] = [
    { title: land ? "Plot" : "Home", items: [...flags, ...amen.filter((a) => !UTIL.test(a) && !NEAR.test(a))] },
    { title: "Utilities", items: amen.filter((a) => UTIL.test(a)) },
    { title: "Nearby", items: amen.filter((a) => NEAR.test(a) && !UTIL.test(a)) },
  ]
    .map((g) => ({ ...g, items: [...new Set(g.items)].sort((a, b) => a.localeCompare(b)) }))
    .filter((g) => g.items.length);

  const transferAt = { CDA: "CDA", RDA: "RDA", NOC: "Society office" }[r.approvedBy ?? ""] ?? (papers?.startsWith("Registry") ? "Registrar office" : "");
  const payment = rows([
    ["Asking price", priceLong(price)],
    [soldBySqft(kind.slug) ? "Price per sq ft" : "Price per marla", card.perUnit],
    ["Installments", r.installments === null ? null : r.installments ? "Available" : "No"],
    ["Transfer at", transferAt],
  ]);

  const chips = [kind.label, sizeText(size), !land && r.bedrooms ? `${r.bedrooms} beds` : null, r.yearBuilt ? ageBucket(r.yearBuilt) : r.possession ? "Possession ready" : null].filter(Boolean) as string[];
  const sellerName = r.customer.customer?.displayName ?? r.customer.fullName;
  const status = r.status === "SOLD" ? "SOLD" : r.status === "PAUSED" ? "PAUSED" : "LIVE";

  return {
    id: r.id,
    slug: r.slug,
    ref,
    status,
    soldAt: r.soldAt?.toISOString() ?? null,
    title: r.title,
    h1: `${r.title.charAt(0).toUpperCase()}${r.title.slice(1)} for sale in ${locality.name}`,
    description: r.description ?? "",
    category: category.slug,
    categoryLabel: category.label,
    kind: kind.slug,
    kindLabel: kind.label,
    kindPlural: kind.plural,
    price,
    priceText: priceLong(price),
    perUnit: card.perUnit,
    sizeText: sizeText(size),
    sizeLong: sizeWithSqft(size),
    papers,
    address,
    locality,
    city: { id: r.region.id, name: r.region.name, slug: r.region.slug },
    lat: card.lat,
    lng: card.lng,
    exactPin: r.lat !== null && r.lng !== null,
    images: r.images.map((img, i) => ({ url: img.url, alt: `${r.title} in ${locality.name}, photo ${i + 1}` })),
    chips,
    details,
    features,
    payment,
    benchmark,
    seller: { kind: r.customer.kind === "AGENCY" || r.customer.kind === "AGENT" ? r.customer.kind : "OWNER", name: sellerName, initials: initials(sellerName) },
    bedrooms: r.bedrooms,
    publishedAt: r.publishedAt?.toISOString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
  };
}

const quantile = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
};

/** Price per marla against the area's daily medians of the last 90 days; null without enough data. */
async function benchmarkFor(r: DetailRow): Promise<Benchmark | null> {
  const { kind } = kindOf(r);
  const legacy = kind.legacy === "HOUSE" || kind.legacy === "PLOT" ? kind.legacy : null;
  const marla = marlaOf(sizeOf(r));
  if (!legacy || !marla || !r.locality) return null;
  const top = r.locality.parent ?? r.locality;
  const ids = await prisma.locality.findMany({ where: { OR: [{ slug: top.slug, regionId: r.regionId }, { parent: { slug: top.slug }, regionId: r.regionId }] }, select: { id: true } });
  const since = new Date(Date.now() - 90 * 86_400_000);
  const snaps = await prisma.areaPriceSnapshot.findMany({ where: { localityId: { in: ids.map((i) => i.id) }, category: legacy, day: { gte: since } }, select: { medianPerMarla: true } });
  if (snaps.length < 3) return null;
  const values = snaps.map((s) => Number(s.medianPerMarla) / 100_000).sort((a, b) => a - b);
  const median = quantile(values, 0.5);
  const thisLac = Number(r.pricePkr) / marla / 100_000;
  return {
    area: top.name,
    kindPlural: legacy === "HOUSE" ? "Houses" : "Plots",
    medianLac: Number(median.toFixed(1)),
    p25Lac: Number(quantile(values, 0.25).toFixed(1)),
    p75Lac: Number(quantile(values, 0.75).toFixed(1)),
    thisLac: Number(thisLac.toFixed(1)),
    diffPct: Math.round((thisLac / median - 1) * 100),
    samples: values.length,
  };
}

/** Same city and group, nearest price first. */
export async function similarTo(p: PropertyDetail, take = 12): Promise<CardListing[]> {
  const rows = await prisma.listing.findMany({ where: { AND: [LIVE, { regionId: p.city.id, id: { not: p.id } }, typeWhere({ type: p.category })!] }, select: CARD, take: 200 });
  return rows
    .map(cardOf)
    .sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price))
    .slice(0, take);
}

/** Slugs for the sitemap: live listings only. */
export async function liveSlugs(): Promise<{ slug: string; updatedAt: Date }[]> {
  return prisma.listing.findMany({ where: LIVE, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 5000 });
}

export { categoryBySlug, kindBySlug };
export type { CategorySlug };
