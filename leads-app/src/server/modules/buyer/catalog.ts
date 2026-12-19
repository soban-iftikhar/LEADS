import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { ON_SITE } from "@/server/db/soft-delete";
import { FURNISHING, floorText, hasFact, type TypedFact } from "@/lib/listing-facts";
import { propertyType, typeFilter, typeOfListing, typesInGroup } from "@/lib/property-types";
import { CATEGORIES, categoryBySlug, kindBySlug, kindOf, soldBySqft, type CategorySlug } from "@/features/buyer/catalog";
import { listingRef, marlaOf, perMarlaText, perSqftText, plural, priceLong, priceShort, sizeText, sizeWithSqft, type SizeFacts } from "@/features/buyer/format";
import { distanceMetres, inArea, parseArea, type Filters, type Sort } from "@/features/buyer/query";
import type { AreaNode, Benchmark, CardListing, CategoryCount, City, Fact, FooterData, NavData, PropertyDetail } from "@/features/buyer/types";
import { toSqft } from "@/server/modules/listings/rules";
import { setting } from "@/server/modules/settings/service";
import { officeDetails } from "@/server/modules/site/content";
import type { SizeUnit } from "@/types/api";

/**
 * The public buyer catalog (DESIGN_GUIDE 4, 6, 7). Only APPROVED listings are listed; SOLD and
 * PAUSED ones keep their page with a banner. Nothing here selects the seller's phone or email.
 */

export const PAGE_SIZE = 12;
const LIVE: Prisma.ListingWhereInput = { status: "APPROVED", ...ON_SITE, pricePkr: { not: null } };

/** Photos a card can slide through; the rest are on the listing page. */
const CARD_PHOTOS = 6;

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
  lat: true,
  lng: true,
  publishedAt: true,
  locality: { select: { name: true, slug: true, lat: true, lng: true, parent: { select: { name: true, slug: true, lat: true, lng: true } } } },
  region: { select: { name: true, slug: true } },
  images: { select: { url: true }, orderBy: { position: "asc" as const }, take: CARD_PHOTOS },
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

/** Three facts per type, so every card of a type reads the same. A missing count shows as "–". */
function factsOf(r: { category: string; bedrooms: number | null; bathrooms: number | null }, kindLabel: string, size: SizeFacts, perUnit: string | null): Fact[] {
  const n = (v: number | null, one: string) => (v ? plural(v, one) : `– ${one}s`);
  const sz: Fact = { icon: "size", text: sizeText(size) };
  if (r.category === "HOUSE" || r.category === "FLAT") return [sz, { icon: "bed", text: n(r.bedrooms, "bed") }, { icon: "bath", text: n(r.bathrooms, "bath") }];
  if (r.category === "COMMERCIAL") return [{ icon: "type", text: kindLabel }, sz, { icon: "bath", text: n(r.bathrooms, "washroom") }];
  return [{ icon: "type", text: kindLabel }, sz, { icon: "rate", text: (perUnit ?? "").replace(" / marla", "/marla") }];
}

function cardOf(r: CardRow): CardListing {
  const { kind, category } = kindOf(r);
  const label = typeOfListing(r)?.label ?? kind.label;
  const price = Number(r.pricePkr ?? 0);
  const size = sizeOf(r);
  const at = coords(r);
  const perUnit = soldBySqft(kind.slug) ? perSqftText(price, size) : perMarlaText(price, size);
  return {
    id: r.id,
    slug: r.slug,
    href: `/property/${r.slug}`,
    title: `${r.title}, ${r.locality?.name ?? r.region.name}`,
    price,
    priceText: priceLong(price),
    priceShort: priceShort(price),
    perUnit,
    kind: kind.slug,
    kindLabel: label,
    category: category.slug,
    locality: r.locality?.name ?? "",
    city: r.region.name,
    image: r.images[0]?.url ?? null,
    images: r.images.map((i) => i.url),
    facts: factsOf(r, label, size, perUnit),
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

function typeWhere(f: Partial<Pick<Filters, "type" | "kind" | "sub">>): Prisma.ListingWhereInput | null {
  const t = propertyType(f.sub);
  if (t) return typeFilter(t); // the same rule the counts use

  const kinds = f.kind ? [kindBySlug(f.kind)!.kind] : categoryBySlug(f.type)?.kinds;
  return kinds ? { category: { in: kinds.map((k) => k.value) } } : null;
}

// ---------------------------------------------------------------- counts (header menus, chips, footer)

type Counts = Map<string, Map<string, number>>; // regionId -> kind slug, or "t:" + property type slug -> n

const liveCounts = cache(async (): Promise<Counts> => {
  const rows = await prisma.listing.groupBy({ by: ["regionId", "category", "subType"], where: LIVE, _count: { _all: true } });
  const out: Counts = new Map();
  for (const r of rows) {
    const m = out.get(r.regionId) ?? new Map<string, number>();
    const add = (key: string) => m.set(key, (m.get(key) ?? 0) + r._count._all);
    add(kindOf(r).kind.slug);
    const t = typeOfListing(r);
    if (t) add(`t:${t.slug}`);
    out.set(r.regionId, m);
  }
  return out;
});

function categoryCounts(byKind: Map<string, number> | undefined): CategoryCount[] {
  return CATEGORIES.map((c) => {
    const kinds = c.kinds.map((k) => ({ slug: k.slug, label: k.label, plural: k.plural, count: byKind?.get(k.slug) ?? 0 }));
    const types = typesInGroup(c.slug).map((t) => ({ slug: t.slug, label: t.label, plural: t.plural, count: byKind?.get(`t:${t.slug}`) ?? 0 }));
    return { slug: c.slug, label: c.label, title: c.title, sub: c.sub, count: kinds.reduce((s, k) => s + k.count, 0), kinds, types };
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
      types: c.types.map((t) => ({ ...t, byCity: cities.map((city) => ({ city, count: counts.get(city.id)?.get(`t:${t.slug}`) ?? 0 })) })),
    })),
  };
});

const SOCIAL_ORDER = ["Facebook", "Instagram", "LinkedIn", "TikTok", "X", "YouTube"];

export const footerData = cache(async (): Promise<FooterData> => {
  const [cities, counts, social, contact, areaRows, allAreas] = await Promise.all([
    buyerCities(),
    liveCounts(),
    setting("site.social"),
    officeDetails(),
    prisma.listing.groupBy({ by: ["localityId"], where: { ...LIVE, localityId: { not: null } }, _count: { _all: true } }),
    prisma.locality.findMany({ where: { active: true, archivedAt: null }, select: { id: true, regionId: true, name: true, slug: true, parentId: true } }),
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
  // every top-level area of a city for the quick searches: most listings first, then the largest
  // (most sub-areas), then A to Z, so a city with few listings still gets full columns
  const subAreas = new Map<string, number>();
  for (const a of allAreas) if (a.parentId) subAreas.set(a.parentId, (subAreas.get(a.parentId) ?? 0) + 1);
  const popularOf = (cityId: string) => {
    const live = areas.get(cityId);
    return allAreas
      .filter((a) => a.regionId === cityId && !a.parentId)
      .map((a) => ({ name: a.name, slug: a.slug, listings: live?.get(a.slug)?.count ?? 0, parts: subAreas.get(a.id) ?? 0 }))
      .sort((a, b) => b.listings - a.listings || b.parts - a.parts || a.name.localeCompare(b.name))
      .map(({ name, slug }) => ({ name, slug }));
  };
  return {
    cities: cities.map((city) => ({
      city,
      categories: categoryCounts(counts.get(city.id)),
      areas: [...(areas.get(city.id)?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
      popular: popularOf(city.id),
    })),
    social: social.filter((s) => s.href).sort((a, b) => SOCIAL_ORDER.indexOf(a.name) - SOCIAL_ORDER.indexOf(b.name)),
    contact,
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

/** Listings keep their own unit, so sizes compare in sq ft; 1 sq ft of slack covers rounding. */
function sizeWhere(f: Filters): Prisma.ListingWhereInput | null {
  if (!f.size_min && !f.size_max) return null;
  const unit = (f.unit ?? "marla").toUpperCase() as SizeUnit;
  return { sizeSqft: { ...(f.size_min ? { gte: toSqft(f.size_min, unit) - 1 } : {}), ...(f.size_max ? { lte: toSqft(f.size_max, unit) + 1 } : {}) } };
}

async function searchWhere(cityId: string, f: Filters): Promise<Prisma.ListingWhereInput> {
  const and: Prisma.ListingWhereInput[] = [LIVE, { regionId: cityId }];
  const t = typeWhere(f);
  if (t) and.push(t);
  const ids = await areaIds(cityId, f.area);
  if (ids) and.push({ localityId: { in: ids } });
  if (f.min || f.max) and.push({ pricePkr: { ...(f.min ? { gte: BigInt(Math.round(f.min)) } : {}), ...(f.max ? { lte: BigInt(Math.round(f.max)) } : {}) } });
  const size = sizeWhere(f);
  if (size) and.push(size);
  if (f.beds) and.push({ bedrooms: f.beds >= 5 ? { gte: 5 } : f.beds });
  if (f.baths) and.push({ bathrooms: f.baths >= 5 ? { gte: 5 } : f.baths });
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

/** Every area of a city as a two-level tree, A to Z, with how many live listings each holds. */
export async function cityAreas(cityId: string): Promise<AreaNode[]> {
  const [rows, counts] = await Promise.all([
    prisma.locality.findMany({ where: { regionId: cityId, active: true, archivedAt: null }, select: { id: true, slug: true, name: true, aliases: true, parentId: true }, orderBy: { name: "asc" } }),
    prisma.listing.groupBy({ by: ["localityId"], where: { ...LIVE, regionId: cityId }, _count: { _all: true } }),
  ]);
  const count = new Map(counts.map((c) => [c.localityId, c._count._all]));
  const known = new Set(rows.map((r) => r.id));
  const own = (r: (typeof rows)[number]) => ({ slug: r.slug, name: r.name, aliases: r.aliases, count: count.get(r.id) ?? 0 });
  return rows
    .filter((r) => !r.parentId || !known.has(r.parentId))
    .map((r) => {
      const children = rows.filter((c) => c.parentId === r.id).map(own);
      const node = own(r);
      return { ...node, count: children.reduce((n, c) => n + c.count, node.count), children };
    });
}

// ---------------------------------------------------------------- home

/** Cards in one row of the home page; the row scrolls sideways. */
const HOME_ROW = 8;

export type HomeData = {
  city: City;
  total: number;
  areas: number;
  sections: (CategoryCount & { cards: CardListing[] })[];
  pins: CardListing[];
};

/** Everything the home page shows, read in one round of parallel queries: each trip to the database costs a network hop. */
async function readHome(city: City): Promise<HomeData> {
  const where = (type: CategorySlug) => ({ AND: [LIVE, { regionId: city.id }, typeWhere({ type })!] });
  const [counts, rows, byArea, recent] = await Promise.all([
    cityCounts(city.id),
    Promise.all(CATEGORIES.map((c) => prisma.listing.findMany({ where: where(c.slug), select: CARD, orderBy: ORDER.new, take: HOME_ROW }))),
    prisma.listing.groupBy({ by: ["localityId"], where: { ...LIVE, regionId: city.id, localityId: { not: null } } }),
    // hero: four recent homes in different areas sit on the yellow houses
    prisma.listing.findMany({ where: where("residential"), select: CARD, orderBy: ORDER.new, take: 24 }),
  ]);
  const sections = counts.map((c, i) => ({ ...c, cards: rows[i].map(cardOf) }));
  const locs = await prisma.locality.findMany({ where: { id: { in: byArea.map((a) => a.localityId!) } }, select: { slug: true, parent: { select: { slug: true } } } });

  const seen = new Set<string>();
  const pins: CardListing[] = [];
  for (const r of recent) {
    const top = r.locality?.parent?.slug ?? r.locality?.slug ?? "";
    if (seen.has(top)) continue;
    seen.add(top);
    pins.push(cardOf(r));
    if (pins.length === 4) break;
  }

  return { city, total: counts.reduce((s, c) => s + c.count, 0), areas: new Set(locs.map((l) => (l.parent ?? l).slug)).size, sections, pins };
}

// the home page is the same for every visitor: keep it a minute instead of asking the database on every click
const cachedHome = unstable_cache(readHome, ["buyer-home"], { revalidate: 60 });

export const homeData = (city: City): Promise<HomeData> => cachedHome(city);

// ---------------------------------------------------------------- saved

export async function cardsByIds(ids: string[]): Promise<CardListing[]> {
  if (!ids.length) return [];
  const rows = await prisma.listing.findMany({ where: { id: { in: ids }, ...ON_SITE, status: { in: ["APPROVED", "SOLD", "PAUSED"] } }, select: CARD });
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows.map(cardOf).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

// ---------------------------------------------------------------- property detail

const DETAIL = {
  ...CARD,
  description: true,
  addressText: true,
  amenities: true,
  parkingSpaces: true,
  storeys: true,
  floor: true,
  totalFloors: true,
  yearBuilt: true,
  furnishing: true,
  approvedBy: true,
  possession: true,
  installments: true,
  isCorner: true,
  isParkFacing: true,
  isBoulevard: true,
  status: true,
  soldAt: true,
  updatedAt: true,
  localityId: true,
  regionId: true,
  images: { select: { url: true }, orderBy: { position: "asc" as const } },
  media: { select: { id: true, kind: true, title: true, url: true }, orderBy: { createdAt: "asc" as const } },
  region: { select: { id: true, name: true, slug: true } },
  customer: { select: { fullName: true, kind: true, customer: { select: { displayName: true } } } },
} satisfies Prisma.ListingSelect;

type DetailRow = Prisma.ListingGetPayload<{ select: typeof DETAIL }>;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Live, sold or paused listings have a page; anything else is not found. */
export const propertyBySlug = cache(async (slug: string): Promise<PropertyDetail | null> => {
  const r = await prisma.listing.findFirst({ where: { slug, ...ON_SITE, status: { in: ["APPROVED", "SOLD", "PAUSED"] }, pricePkr: { not: null } }, select: DETAIL });
  if (!r) return null;
  return detailOf(r, await benchmarkFor(r));
});

function detailOf(r: DetailRow, benchmark: Benchmark | null): PropertyDetail {
  const card = cardOf(r as unknown as CardRow);
  const { kind, category } = kindOf(r);
  const size = sizeOf(r);
  const price = Number(r.pricePkr);
  const locality = r.locality ? { name: r.locality.name, slug: r.locality.slug } : { name: r.region.name, slug: "" };
  const address = [r.addressText, locality.name, r.region.name].filter(Boolean).join(", ");
  const fact = <T,>(key: TypedFact, value: T): T | null => (hasFact(r.category, key) ? value : null);
  const yesNo = (v: boolean | null) => (v === null ? null : v ? "Yes" : "No");
  const extras = [r.isCorner && "Corner", r.isParkFacing && "Park facing", r.isBoulevard && "On a boulevard"].filter(Boolean).join(", ");
  const rows: [string, string | number | null][] = [
    ["Type", card.kindLabel],
    ["Size", sizeWithSqft(size)],
    ["Price", priceLong(price)],
    [soldBySqft(kind.slug) ? "Price per sq ft" : "Price per marla", card.perUnit],
    ["Bedrooms", fact("bedrooms", r.bedrooms)],
    [r.category === "COMMERCIAL" ? "Washrooms" : "Bathrooms", fact("bathrooms", r.bathrooms)],
    ["Parking", fact("parkingSpaces", r.parkingSpaces ? `${r.parkingSpaces} ${r.parkingSpaces === 1 ? "car" : "cars"}` : null)],
    ["Storeys", fact("storeys", r.storeys)],
    ["Floor", fact("floor", r.floor === null ? null : `${floorText(r.floor)}${r.totalFloors ? ` of ${r.totalFloors}` : ""}`)],
    ["Year built", fact("yearBuilt", r.yearBuilt)],
    ["Furnishing", fact("furnishing", r.furnishing ? (FURNISHING[r.furnishing] ?? null) : null)],
    ["Approved by", r.approvedBy],
    ["Possession", yesNo(r.possession)],
    ["Installments", yesNo(r.installments)],
    ["Position", extras || null],
    ["Area", locality.name],
    ["City", r.region.name],
    ["Address", r.addressText],
  ];
  const files = (k: "VIDEO" | "DOCUMENT") => r.media.filter((m) => m.kind === k).map(({ id, title, url }) => ({ id, title, url }));

  const sellerName = r.customer.customer?.displayName ?? r.customer.fullName;
  const status = r.status === "SOLD" ? "SOLD" : r.status === "PAUSED" ? "PAUSED" : "LIVE";

  return {
    id: r.id,
    slug: r.slug,
    ref: listingRef(r.id),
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
    address,
    locality,
    city: { id: r.region.id, name: r.region.name, slug: r.region.slug },
    lat: card.lat,
    lng: card.lng,
    exactPin: r.lat !== null && r.lng !== null,
    images: r.images.map((img, i) => ({ url: img.url, alt: `${r.title} in ${locality.name}, photo ${i + 1}` })),
    videos: files("VIDEO"),
    documents: files("DOCUMENT"),
    specs: card.facts,
    details: rows.flatMap(([label, v]) => (v === null || v === "" ? [] : [{ label, value: String(v) }])),
    features: [...new Set(r.amenities.map((a) => a.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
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
  const type = kind.value === "HOUSE" || kind.value === "PLOT" ? kind.value : null;
  const marla = marlaOf(sizeOf(r));
  if (!type || !marla || !r.locality || !(await setting("site.price_compare"))) return null;
  const top = r.locality.parent ?? r.locality;
  const ids = await prisma.locality.findMany({ where: { OR: [{ slug: top.slug, regionId: r.regionId }, { parent: { slug: top.slug }, regionId: r.regionId }] }, select: { id: true } });
  const since = new Date(Date.now() - 90 * 86_400_000);
  const snaps = await prisma.areaPriceSnapshot.findMany({ where: { localityId: { in: ids.map((i) => i.id) }, category: type, day: { gte: since } }, select: { medianPerMarla: true } });
  if (snaps.length < 3) return null;
  const values = snaps.map((s) => Number(s.medianPerMarla) / 100_000).sort((a, b) => a - b);
  const median = quantile(values, 0.5);
  const thisLac = Number(r.pricePkr) / marla / 100_000;
  return {
    area: top.name,
    kindPlural: type === "HOUSE" ? "Houses" : "Plots",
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

const NEAR_M = 5000;

/** Other live listings within 5 km, nearest first: the price pins on the property's map. */
export async function listingsNear(p: PropertyDetail, take = 24): Promise<CardListing[]> {
  if (p.lat === null || p.lng === null) return [];
  const at = { lat: p.lat, lng: p.lng };
  const rows = await prisma.listing.findMany({ where: { AND: [LIVE, { regionId: p.city.id, id: { not: p.id } }] }, select: CARD, orderBy: ORDER.new, take: 1000 });
  return rows
    .map(cardOf)
    .flatMap((c) => (c.lat === null || c.lng === null ? [] : [{ c, metres: distanceMetres(at, { lat: c.lat, lng: c.lng }) }]))
    .filter((x) => x.metres <= NEAR_M)
    .sort((a, b) => a.metres - b.metres)
    .slice(0, take)
    .map((x) => x.c);
}

/** Slugs for the sitemap: live listings only. */
export async function liveSlugs(): Promise<{ slug: string; updatedAt: Date }[]> {
  return prisma.listing.findMany({ where: LIVE, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 5000 });
}
