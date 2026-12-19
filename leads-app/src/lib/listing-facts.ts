import type { FormType } from "@/lib/property-types";

/**
 * Which facts each kind of property has (DR-63). The admin form, the form a seller fills in and the
 * services all read this one table, so a plot is never asked for beds and never keeps a floor.
 */
const HOMES: readonly FormType[] = ["HOUSE", "FLAT"];
const BUILT: readonly FormType[] = ["HOUSE", "FLAT", "COMMERCIAL"];
const STACKED: readonly FormType[] = ["FLAT", "COMMERCIAL"];

export const FACT_TYPES = {
  bedrooms: HOMES,
  bathrooms: BUILT,
  parkingSpaces: BUILT,
  storeys: ["HOUSE", "COMMERCIAL"],
  floor: STACKED,
  totalFloors: STACKED,
  yearBuilt: BUILT,
  furnishing: BUILT,
} as const satisfies Record<string, readonly FormType[]>;

export type TypedFact = keyof typeof FACT_TYPES;

export const hasFact = (category: string, fact: TypedFact): boolean => (FACT_TYPES[fact] as readonly string[]).includes(category);

export const FURNISHING: Record<string, string> = { FURNISHED: "Furnished", SEMI: "Semi furnished", UNFURNISHED: "Unfurnished" };
export const APPROVED_BY: Record<string, string> = { CDA: "CDA", RDA: "RDA", NOC: "NOC" };

/** "Ground floor", "3rd floor": 0 is the ground floor. */
export function floorText(floor: number): string {
  if (floor === 0) return "Ground floor";
  const tens = floor % 100;
  const end = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[floor % 10] ?? "th");
  return `${floor}${end} floor`;
}
