// The buyer site's property groups and types. One list drives the header menus, the home sections,
// the filters and the footer, so every place shows the same groups in the same order.
//
// Groups keep this fixed order (the nav order). Types inside a group, and every other option list,
// are shown alphabetically (see `alpha`).

export type CategorySlug = "residential" | "commercial" | "land";

export type Kind = {
  slug: string;
  /** "House" */
  label: string;
  /** "Houses", for "Houses for sale in G-13" */
  plural: string;
  /** Seller-side category the type maps to (listings.category). */
  legacy: "HOUSE" | "FLAT" | "PLOT" | "COMMERCIAL";
};

export type Category = {
  slug: CategorySlug;
  label: string;
  /** Home section heading. */
  title: string;
  sub: string;
  kinds: readonly Kind[];
};

/** Sorts option lists A to Z; "Something else" style catch-alls stay last. */
export function alpha<T>(items: readonly T[], label: (t: T) => string): T[] {
  const last = (t: T) => /^(something else|other)$/i.test(label(t));
  return [...items].sort((a, b) => Number(last(a)) - Number(last(b)) || label(a).localeCompare(label(b), "en", { sensitivity: "base" }));
}

const kinds = (list: Kind[]) => alpha(list, (k) => k.label);

export const CATEGORIES: readonly Category[] = [
  {
    slug: "residential",
    label: "Residential",
    title: "Residential properties",
    sub: "Houses, flats and portions our team has visited",
    kinds: kinds([
      { slug: "house", label: "House", plural: "Houses", legacy: "HOUSE" },
      { slug: "villa", label: "Villa", plural: "Villas", legacy: "HOUSE" },
      { slug: "apartment", label: "Apartment", plural: "Apartments", legacy: "FLAT" },
      { slug: "upper-portion", label: "Upper portion", plural: "Upper portions", legacy: "HOUSE" },
      { slug: "lower-portion", label: "Lower portion", plural: "Lower portions", legacy: "HOUSE" },
      { slug: "penthouse", label: "Penthouse", plural: "Penthouses", legacy: "FLAT" },
      { slug: "farm-house", label: "Farm house", plural: "Farm houses", legacy: "HOUSE" },
    ]),
  },
  {
    slug: "commercial",
    label: "Commercial",
    title: "Commercial properties",
    sub: "Shops, offices and buildings with papers seen",
    kinds: kinds([
      { slug: "shop", label: "Shop", plural: "Shops", legacy: "COMMERCIAL" },
      { slug: "office", label: "Office", plural: "Offices", legacy: "COMMERCIAL" },
      { slug: "warehouse", label: "Warehouse", plural: "Warehouses", legacy: "COMMERCIAL" },
      { slug: "building", label: "Building", plural: "Buildings", legacy: "COMMERCIAL" },
    ]),
  },
  {
    slug: "land",
    label: "Land",
    title: "Plots & land",
    sub: "Plots and files with the allotment or transfer letter seen",
    kinds: kinds([
      { slug: "residential-plot", label: "Residential plot", plural: "Residential plots", legacy: "PLOT" },
      { slug: "commercial-plot", label: "Commercial plot", plural: "Commercial plots", legacy: "PLOT" },
      { slug: "agricultural-land", label: "Agricultural land", plural: "Agricultural land", legacy: "PLOT" },
      { slug: "plot-file", label: "Plot file", plural: "Plot files", legacy: "PLOT" },
    ]),
  },
];

export const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];
export const KIND_SLUGS = CATEGORIES.flatMap((c) => c.kinds.map((k) => k.slug)) as [string, ...string[]];

const KIND = new Map(CATEGORIES.flatMap((c) => c.kinds.map((k) => [k.slug, { kind: k, category: c }] as const)));

export function categoryBySlug(slug: string | null | undefined): Category | null {
  return CATEGORIES.find((c) => c.slug === slug) ?? null;
}

export function kindBySlug(slug: string | null | undefined): { kind: Kind; category: Category } | null {
  return (slug && KIND.get(slug)) || null;
}

/** The type of a listing, falling back to the seller-side category for listings saved before types existed. */
export function kindOf(listing: { subType: string | null; category: string }): { kind: Kind; category: Category } {
  const found = kindBySlug(listing.subType);
  if (found) return found;
  const fallback = { HOUSE: "house", FLAT: "apartment", PLOT: "residential-plot", COMMERCIAL: "shop" }[listing.category] ?? "house";
  return KIND.get(fallback)!;
}

export const isLand = (c: CategorySlug) => c === "land";
/** Flats and shops are sold by covered area, not by marla. */
export const soldBySqft = (kind: string) => ["apartment", "penthouse", "shop", "office"].includes(kind);

// ------------------------------------------------------------------ readable search addresses

type Entry = { type?: CategorySlug; kind?: string };
const segmentOf = (k: Kind) => k.plural.toLowerCase().replace(/ /g, "-");

/** "houses" or "house" -> that type, "land" or "plots" -> that group; null for anything else. */
export function entryOf(segment: string): Entry | null {
  const s = segment === "plots" ? "land" : segment;
  const group = categoryBySlug(s);
  if (group) return { type: group.slug, kind: undefined };
  for (const { kind, category } of KIND.values()) if (kind.slug === s || segmentOf(kind) === s) return { type: category.slug, kind: kind.slug };
  return null;
}

/** /islamabad/houses, /islamabad/land, or /islamabad without a group. */
export function entryPath(city: string, e: Entry): string {
  const k = kindBySlug(e.kind);
  return `/${[city, k ? segmentOf(k.kind) : e.type].filter(Boolean).join("/")}`;
}
