import { SIZE_UNIT } from "@/lib/labels";
import { hasFact } from "@/lib/listing-facts";
import { propertyType } from "@/lib/property-types";
import { adSize, adType } from "@/server/modules/prospects/rules";

/** What a seller's portal ad already says, as the form's starting values (DR-63). Pure, unit-tested. */

export type Ad = {
  title: string;
  description: string | null;
  category: string;
  pricePkr: bigint;
  sizeValue: number;
  sizeUnit: string;
  sizeSqft: number;
  regionId: string | null;
  localityId: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  zameenFloors: number | null;
  floorLevel: number | null;
  builtYear: number | null;
  isFurnished: boolean | null;
  amenities: string[];
};

const text = (v: number | null) => (v === null ? "" : String(v));

/** Only what the ad states and the form would accept; everything else is left for the seller. */
export function valuesFromAd(ad: Ad): Record<string, string> {
  const kind = adType(ad.category, `${ad.title} ${ad.description ?? ""}`);
  const size = adSize(ad.sizeValue, ad.sizeUnit, ad.sizeSqft);
  const form = kind?.form ?? "";
  const within = (v: number | null, min: number, max: number) => (v !== null && v >= min && v <= max ? v : null);
  const fact = (key: Parameters<typeof hasFact>[1], v: number | null) => (hasFact(form, key) ? text(v) : "");
  return {
    subType: kind?.type ?? "",
    pricePkr: ad.pricePkr >= BigInt(1000) ? ad.pricePkr.toString() : "",
    sizeValue: size ? String(Math.round(size.value * 100) / 100) : "",
    sizeUnit: size?.unit ?? "MARLA",
    regionId: ad.regionId ?? "",
    localityId: ad.localityId ?? "",
    // portals write 0 when the seller left it out
    bedrooms: fact("bedrooms", within(ad.bedrooms, 1, 50)),
    bathrooms: fact("bathrooms", within(ad.bathrooms, 1, 50)),
    storeys: fact("storeys", within(ad.zameenFloors, 1, 60)),
    floor: fact("floor", within(ad.floorLevel, 0, 200)),
    yearBuilt: fact("yearBuilt", within(ad.builtYear, 1900, new Date().getFullYear() + 5)),
    furnishing: hasFact(form, "furnishing") && ad.isFurnished ? "FURNISHED" : "",
    isCorner: ad.amenities.includes("corner-plot") ? "yes" : "",
    isParkFacing: ad.amenities.includes("park-facing") ? "yes" : "",
  };
}

type Told = { subType: string; bedrooms: number | null; bathrooms: number | null; parkingSpaces: number | null; storeys: number | null; possession: boolean | null; installments: boolean | null };

/** The seller's answers as plain facts for the text AI writes; only what they filled in. */
export function factLines(a: Told): string[] {
  const n = (v: number | null, one: string, many: string) => v !== null && v > 0 && `${v} ${v === 1 ? one : many}`;
  const form = propertyType(a.subType)?.form ?? "";
  return [
    hasFact(form, "bedrooms") && n(a.bedrooms, "bedroom", "bedrooms"),
    hasFact(form, "bathrooms") && n(a.bathrooms, "bathroom", "bathrooms"),
    hasFact(form, "parkingSpaces") && a.parkingSpaces ? `parking for ${n(a.parkingSpaces, "car", "cars")}` : false,
    hasFact(form, "storeys") && n(a.storeys, "storey", "storeys"),
    a.possession === true && "ready for possession",
    a.installments === true && "available on installments",
  ].filter((x): x is string => !!x);
}

/** "5 Marla" */
export const sizeWords = (value: string | number, unit: string) => `${value} ${SIZE_UNIT[unit] ?? unit}`;
