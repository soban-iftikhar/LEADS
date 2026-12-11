// Search filters live in the URL (DESIGN_GUIDE 6.2), so a search survives refresh, back and sharing.
// Parsing is forgiving: an unknown or malformed value is dropped, never an error page.
import { z } from "zod";
import { CATEGORY_SLUGS, KIND_SLUGS, kindBySlug, type CategorySlug } from "./catalog";

export const SORTS = ["new", "price-asc", "price-desc", "ppm-asc", "size-desc"] as const;
export type Sort = (typeof SORTS)[number];

/** Sort options, A to Z like every other option list. */
export const SORT_LABELS: Record<Sort, string> = {
  "size-desc": "Biggest first",
  new: "Newest",
  "price-desc": "Price: high to low",
  "price-asc": "Price: low to high",
  "ppm-asc": "Price per marla: low to high",
};

export const PAPERS = { allotment: "Allotment letter", file: "File", registry: "Registry", transfer: "Transfer letter" } as const;
export const APPROVALS = { cda: "CDA", noc: "Society NOC", rda: "RDA" } as const;
export const FLAGS = { boulevard: "Main boulevard", corner: "Corner", "park-facing": "Park facing" } as const;
export const FURNISHING = { furnished: "Furnished", semi: "Semi-furnished", unfurnished: "Unfurnished" } as const;
export const UNITS = { kanal: "Kanal", marla: "Marla", sqft: "Sq ft" } as const;

const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const list = <T extends string>(allowed: readonly T[]) =>
  z
    .string()
    .optional()
    .transform((v) => [...new Set((v ?? "").split(",").map((s) => s.trim().toLowerCase()))].filter((s): s is T => (allowed as readonly string[]).includes(s)));

const num = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => {
      const n = Number(v);
      return v && Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
    });

const oneOf = <T extends string>(allowed: readonly T[]) =>
  z
    .string()
    .optional()
    .transform((v) => ((allowed as readonly string[]).includes(v ?? "") ? (v as T) : undefined));

const flag = z
  .string()
  .optional()
  .transform((v) => v === "1" || undefined);

const AREA_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export const filterSchema = z.object({
  type: oneOf(CATEGORY_SLUGS),
  kind: oneOf(KIND_SLUGS),
  area: z
    .string()
    .optional()
    .transform((v) => [...new Set((v ?? "").split(",").map((s) => s.trim().toLowerCase()))].filter((s) => AREA_SLUG.test(s)).slice(0, 10)),
  min: num(10_000_000_000),
  max: num(10_000_000_000),
  size_min: num(100_000),
  size_max: num(100_000),
  unit: oneOf(keysOf(UNITS)),
  beds: num(10),
  baths: num(10),
  papers: list(keysOf(PAPERS)),
  approved: list(keysOf(APPROVALS)),
  possession: flag,
  inst: flag,
  flags: list(keysOf(FLAGS)),
  furnished: list(keysOf(FURNISHING)),
  sort: oneOf(SORTS),
  view: oneOf(["list", "map"] as const),
  within: z
    .string()
    .max(1500)
    .optional()
    .transform((v) => v || undefined),
  page: z
    .string()
    .optional()
    .transform((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n > 1 && n < 10_000 ? n : 1;
    }),
});

export type Filters = z.infer<typeof filterSchema>;

type Raw = Record<string, string | string[] | undefined> | URLSearchParams;

export function parseFilters(raw: Raw): Filters {
  const flat: Record<string, string> = {};
  const entries = raw instanceof URLSearchParams ? [...raw.entries()] : Object.entries(raw);
  for (const [k, v] of entries) {
    const s = Array.isArray(v) ? v[0] : v;
    if (typeof s === "string") flat[k] = s;
  }
  const f = filterSchema.parse(flat);
  // a type that doesn't belong to the chosen group is dropped; a type alone implies its group
  const k = kindBySlug(f.kind);
  if (k && f.type && k.category.slug !== f.type) f.kind = undefined;
  else if (k && !f.type) f.type = k.category.slug as CategorySlug;
  return f;
}

/** Query string for a filter set; empty and default values are left out. */
export function toSearch(f: Partial<Filters>): string {
  const p = new URLSearchParams();
  const set = (k: string, v: string | number | boolean | undefined | string[]) => {
    if (v === undefined || v === false || v === "" || (Array.isArray(v) && !v.length)) return;
    p.set(k, Array.isArray(v) ? v.join(",") : v === true ? "1" : String(v));
  };
  set("type", f.type);
  set("kind", f.kind);
  set("area", f.area);
  set("min", f.min);
  set("max", f.max);
  set("size_min", f.size_min);
  set("size_max", f.size_max);
  if (f.size_min || f.size_max) set("unit", f.unit);
  set("beds", f.beds);
  set("baths", f.baths);
  set("papers", f.papers);
  set("approved", f.approved);
  set("possession", f.possession);
  set("inst", f.inst);
  set("flags", f.flags);
  set("furnished", f.furnished);
  if (f.sort && f.sort !== "new") set("sort", f.sort);
  if (f.view === "map") set("view", "map");
  set("within", f.within);
  if (f.page && f.page > 1) set("page", f.page);
  return p.toString();
}

/** Link to the search page of a city with these filters. */
export function searchHref(city: string, f: Partial<Filters> = {}): string {
  const qs = toSearch(f);
  return `/buy/${city}${qs ? `?${qs}` : ""}`;
}

/** Number of filters set beyond group and type (for the "Filters · 3" badge). */
export function activeCount(f: Filters): number {
  return [f.area.length, f.min, f.max, f.size_min, f.size_max, f.beds, f.baths, f.papers.length, f.approved.length, f.possession, f.inst, f.flags.length, f.furnished.length, f.within].filter(Boolean).length;
}

// ------------------------------------------------------------------ drawn map areas (from TurkRealtors)

export type LatLng = [lat: number, lng: number];
export type MapArea = { kind: "circle"; center: LatLng; metres: number } | { kind: "polygon"; points: LatLng[] };

export const RADII = [500, 1000, 2000, 3000, 5000, 10_000] as const;
export const DEFAULT_RADIUS = 2000;
const MIN_RADIUS = 100;
const MAX_RADIUS = 30_000;
export const MAX_POINTS = 40;
const NUMBER = /^-?\d{1,3}(\.\d{1,6})?$/;
const round = (v: number) => Number(v.toFixed(4));
const isPoint = ([lat, lng]: LatLng) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export function areaText(a: MapArea): string {
  if (a.kind === "circle") return ["circle", ...a.center.map(round), Math.round(Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, a.metres)))].join("_");
  return ["poly", ...a.points.flatMap((p) => p.map(round))].join("_");
}

export function parseArea(value: string | undefined): MapArea | null {
  if (!value || value.length > 1500) return null;
  const [kind, ...rest] = value.split("_");
  if (!rest.every((x) => NUMBER.test(x) || /^\d{3,5}$/.test(x))) return null;
  const n = rest.map(Number);
  if (kind === "circle") {
    const [lat, lng, metres] = n;
    if (n.length !== 3 || !isPoint([lat!, lng!]) || metres! < MIN_RADIUS || metres! > MAX_RADIUS) return null;
    return { kind: "circle", center: [lat!, lng!], metres: metres! };
  }
  if (kind !== "poly" || n.length < 6 || n.length > MAX_POINTS * 2 || n.length % 2) return null;
  const points = Array.from({ length: n.length / 2 }, (_, i): LatLng => [n[i * 2]!, n[i * 2 + 1]!]);
  return points.every(isPoint) ? { kind: "polygon", points } : null;
}

export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** Ray casting; good enough at city scale. */
export function inArea(area: MapArea, p: { lat: number; lng: number }): boolean {
  if (area.kind === "circle") return distanceMetres({ lat: area.center[0], lng: area.center[1] }, p) <= area.metres;
  let inside = false;
  const pts = area.points;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [yi, xi] = pts[i]!;
    const [yj, xj] = pts[j]!;
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const distanceText = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
export const radiusText = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${Number((m / 1000).toFixed(1))} km`);
