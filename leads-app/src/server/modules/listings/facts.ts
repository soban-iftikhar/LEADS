import { z } from "zod";
import { hasFact, type TypedFact } from "@/lib/listing-facts";

/**
 * A property's facts as a form sends them (DR-63): every value is text, empty means "not set".
 * Shared by the admin listing form and the form a seller opens from our WhatsApp message.
 */

/** A whole number between min and max, or empty for "not set". */
const whole = (label: string, min: number, max: number) =>
  z.union([z.literal("").transform(() => null), z.coerce.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`)]).default(null);
/** Yes, no, or empty for "not set" (a nullable column). */
const maybe = z.enum(["yes", "no", ""]).default("").transform((v) => (v === "" ? null : v === "yes"));
/** A checkbox: "yes" or empty. */
const check = z.enum(["yes", ""]).default("").transform((v) => v === "yes");
const pick = <T extends readonly [string, ...string[]]>(values: T, label: string) => z.union([z.enum(values), z.literal("")], { error: `Pick ${label} from the list` }).default("").transform((v) => v || null);

export const factShape = {
  bedrooms: whole("Beds", 0, 50),
  bathrooms: whole("Baths", 0, 50),
  parkingSpaces: whole("Parking", 0, 50),
  storeys: whole("Storeys", 1, 60),
  floor: whole("Floor", 0, 200),
  totalFloors: whole("Floors in the building", 1, 200),
  yearBuilt: whole("Year built", 1900, new Date().getFullYear() + 5),
  furnishing: pick(["FURNISHED", "SEMI", "UNFURNISHED"], "furnishing"),
  approvedBy: pick(["CDA", "RDA", "NOC"], "who approved it"),
  possession: maybe,
  installments: maybe,
  isCorner: check,
  isParkFacing: check,
  isBoulevard: check,
};

export type Facts = { [K in keyof typeof factShape]: z.infer<(typeof factShape)[K]> };

export const floorFits = (v: Pick<Facts, "floor" | "totalFloors">) => v.floor === null || v.totalFloors === null || v.floor <= v.totalFloors;
export const FLOOR_MESSAGE = "The floor can't be above the top floor";

/** A plot has no rooms or floors: what doesn't fit the type is cleared, so stale facts never show. */
export function factsFor(category: string, given: Partial<Facts>): Facts {
  const typed = <K extends TypedFact>(key: K): Facts[K] | null => (hasFact(category, key) ? (given[key] ?? null) : null);
  return {
    bedrooms: typed("bedrooms"),
    bathrooms: typed("bathrooms"),
    parkingSpaces: typed("parkingSpaces"),
    storeys: typed("storeys"),
    floor: typed("floor"),
    totalFloors: typed("totalFloors"),
    yearBuilt: typed("yearBuilt"),
    furnishing: typed("furnishing"),
    approvedBy: given.approvedBy ?? null,
    possession: given.possession ?? null,
    installments: given.installments ?? null,
    isCorner: given.isCorner ?? false,
    isParkFacing: given.isParkFacing ?? false,
    isBoulevard: given.isBoulevard ?? false,
  };
}
