// The buyer site's property groups and types. One list drives the header menus, the home sections,
// the filters and the footer, so every place shows the same groups in the same order.
//
// The types are exactly the four of the listing form (listings.category): a buyer can only filter
// by what a seller or our team filled in. A group with one type has no second level.

export type CategorySlug = "residential" | "commercial" | "land";

export type Kind = {
  slug: string;
  /** "House" */
  label: string;
  /** "Houses", for "Houses for sale in G-13" */
  plural: string;
  /** The form's type (listings.category). */
  value: "HOUSE" | "FLAT" | "PLOT" | "COMMERCIAL";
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

export const CATEGORIES: readonly Category[] = [
  {
    slug: "residential",
    label: "Residential",
    title: "Residential properties",
    sub: "Flats and houses, newest first",
    kinds: [
      { slug: "flat", label: "Flat", plural: "Flats", value: "FLAT" },
      { slug: "house", label: "House", plural: "Houses", value: "HOUSE" },
    ],
  },
  {
    slug: "commercial",
    label: "Commercial",
    title: "Commercial properties",
    sub: "Shops, offices and buildings, newest first",
    kinds: [{ slug: "commercial", label: "Commercial", plural: "Commercial properties", value: "COMMERCIAL" }],
  },
  {
    slug: "land",
    label: "Plots",
    title: "Plots",
    sub: "Residential and commercial plots, newest first",
    kinds: [{ slug: "plot", label: "Plot", plural: "Plots", value: "PLOT" }],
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

const BY_VALUE = new Map([...KIND.values()].map((x) => [x.kind.value as string, x]));

export function kindOf(listing: { category: string }): { kind: Kind; category: Category } {
  return BY_VALUE.get(listing.category) ?? KIND.get("house")!;
}

/** The types below a group; none when the group is itself one type. */
export const nested = <T>(c: { kinds: readonly T[] }): readonly T[] => (c.kinds.length > 1 ? c.kinds : []);

/** Flats and commercial property are sold by covered area, not by marla. */
export const soldBySqft = (kind: string) => kind === "flat" || kind === "commercial";

// ------------------------------------------------------------------ readable search addresses

type Entry = { type?: CategorySlug; kind?: string };
const segmentOf = (k: Kind) => k.plural.toLowerCase().replace(/ /g, "-");

/** "houses" or "house" -> that type, "land" or "plots" -> that group; null for anything else. */
export function entryOf(segment: string): Entry | null {
  const s = segment === "plots" ? "land" : segment;
  const group = categoryBySlug(s);
  if (group) return { type: group.slug, kind: undefined };
  for (const { kind, category } of KIND.values()) if (kind.slug === s || segmentOf(kind) === s) return { type: category.slug, kind: nested(category).length ? kind.slug : undefined };
  return null;
}

/** /islamabad/houses, /islamabad/land, or /islamabad without a group. */
export function entryPath(city: string, e: Entry): string {
  const k = kindBySlug(e.kind);
  if (k && !nested(k.category).length) return `/${city}/${k.category.slug}`;
  return `/${[city, k ? segmentOf(k.kind) : e.type].filter(Boolean).join("/")}`;
}
