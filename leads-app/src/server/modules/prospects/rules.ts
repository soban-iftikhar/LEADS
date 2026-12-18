import { typesForForm, type FormType } from "@/lib/property-types";
import type { SizeUnit } from "@/types/api";

/**
 * Turning a seller's portal ad (master.listings) into our listing (DR-59): its type, its size in
 * the form's units, the photo addresses we may fetch, and the seller's name. Pure, unit-tested.
 */

/** A portal category (lowercase, as the crawler stores it) as our form type and property type (DR-57). */
const AD_TYPE: Record<string, { form: FormType; type: string }> = {
  house: { form: "HOUSE", type: "house" },
  portion: { form: "HOUSE", type: "upper-portion" },
  room: { form: "HOUSE", type: "room" },
  farmhouse: { form: "HOUSE", type: "farm-house" },
  flat: { form: "FLAT", type: "flat" },
  penthouse: { form: "FLAT", type: "penthouse" },
  residential_plot: { form: "PLOT", type: "residential-plot" },
  commercial_plot: { form: "PLOT", type: "commercial-plot" },
  shop: { form: "COMMERCIAL", type: "shop" },
  office: { form: "COMMERCIAL", type: "office" },
  warehouse: { form: "COMMERCIAL", type: "warehouse" },
  factory: { form: "COMMERCIAL", type: "factory" },
  building: { form: "COMMERCIAL", type: "building" },
  commercial_other: { form: "COMMERCIAL", type: "other-commercial" },
};

/** The ad's form type and property type, or null for a kind we don't list. A portion is a lower one only when the ad says so. */
export function adType(category: string, text: string): { form: FormType; type: string } | null {
  const t = AD_TYPE[category];
  if (!t) return null;
  return category === "portion" && /\blower\b/i.test(text) ? { ...t, type: "lower-portion" } : t;
}

/** The AI's pick when it is a type of the same form type, else ours. */
export const pickType = (form: FormType, ours: string, suggested: string | null | undefined): string =>
  suggested && typesForForm(form).some((p) => p.slug === suggested) ? suggested : ours;

const UNITS: Record<string, SizeUnit> = { marla: "MARLA", kanal: "KANAL", sqft: "SQFT", sqyd: "SQYD" };
const SQFT = { KANAL: 4500, MARLA: 225 } as const;

/** The ad's size in a unit the form offers. Square metres (and anything else) become kanal, marla or sq ft from the square feet. */
export function adSize(value: number, unit: string, sqft: number): { value: number; unit: SizeUnit } | null {
  const u = UNITS[unit.toLowerCase()];
  if (u && value > 0) return { value, unit: u };
  if (!(sqft > 0)) return null;
  if (sqft % SQFT.KANAL === 0) return { value: sqft / SQFT.KANAL, unit: "KANAL" };
  if (sqft % SQFT.MARLA === 0) return { value: sqft / SQFT.MARLA, unit: "MARLA" };
  return { value: Math.round(sqft), unit: "SQFT" };
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LOCAL_NAME = /(?:^|\.)(?:localhost|local|internal|lan|home|corp)$/i;

/**
 * The ad's photo addresses we may fetch, in the ad's order, at most `max`: https on the default
 * port, a host name (never an IP address, this machine or an intranet name), no credentials.
 * Relative paths (Graana keeps those) are read against the ad's own page.
 */
export function photoUrls(urls: readonly string[], adUrl: string, max: number): string[] {
  const out: string[] = [];
  for (const raw of urls) {
    if (out.length >= max) break;
    let u: URL;
    try {
      u = new URL(raw, adUrl);
    } catch {
      continue;
    }
    const host = u.hostname;
    if (u.protocol !== "https:" || u.port || u.username || u.password) continue;
    if (!host.includes(".") || IPV4.test(host) || host.startsWith("[") || LOCAL_NAME.test(host)) continue;
    if (!out.includes(u.href)) out.push(u.href);
  }
  return out;
}

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(?:1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^2(?:2[4-9]|[3-5]\d)\./];

/** True for an address inside a private, loopback, link-local or multicast range: a photo host must never resolve to one. */
export function privateAddress(address: string, family: number): boolean {
  if (family === 4) return PRIVATE_V4.some((r) => r.test(address));
  const a = address.toLowerCase();
  const mapped = a.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (mapped) return privateAddress(mapped, 4);
  return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("ff");
}

/** A name to show for the seller: their own words without digits or links, else what the ad calls them, else a plain fallback. */
export function sellerName(...names: (string | null | undefined)[]): string {
  for (const n of names) {
    const clean = (n ?? "")
      .replace(/https?:\/\/\S+|\S+@\S+/gi, " ")
      .replace(/[+\d][\d\s\-().]{5,}/g, " ") // phone numbers, also spaced or dashed
      .replace(/[\d+]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s\-–,.|:/]+|[\s\-–,.|:/]+$/g, "")
      .slice(0, 80);
    if (/\p{L}{2,}/u.test(clean)) return clean;
  }
  return "Property owner";
}
