import { z } from "zod";
import { TYPE_SLUGS } from "@/lib/property-types";
import { category, sizeUnit } from "@/server/modules/listings/schema";

/** A whole number between min and max, or empty for "not set". */
const whole = (label: string, min: number, max: number) =>
  z.union([z.literal("").transform(() => null), z.coerce.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`)]).default(null);
/** Yes, no, or empty for "not set" (a nullable column). */
const maybe = z.enum(["yes", "no", ""]).default("").transform((v) => (v === "" ? null : v === "yes"));
/** A checkbox: "yes" or empty. */
const check = z.enum(["yes", ""]).default("").transform((v) => v === "yes");
const pick = <T extends readonly [string, ...string[]]>(values: T, label: string) => z.union([z.enum(values), z.literal("")], { error: `Pick ${label} from the list` }).default("").transform((v) => v || null);

const count = (label: string) => z.union([z.literal("").transform(() => null), z.coerce.number({ error: `${label} must be a number` }).int().min(0).max(50, `${label}: at most 50`)]).default(null);

export const listingSchema = z.object({
  id: z.uuid().optional(),
  customerId: z.uuid("Pick a customer").optional(),
  category,
  subType: z.union([z.enum(TYPE_SLUGS), z.literal("")], { error: "Pick a property type from the list" }).default(""),
  sizeValue: z.string().trim().regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter the size as a number, like 10 or 7.5"),
  sizeUnit,
  localityId: z.uuid("Pick an area"),
  pricePkr: z.coerce.number({ error: "Price is needed" }).int().min(1000, "Price is needed").max(100_000_000_000),
  bedrooms: count("Beds"),
  bathrooms: count("Baths"),
  addressText: z.string().trim().max(200).optional(),
  ownerName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(4000, "At most 4000 characters").optional(),
  state: z.string().max(20).optional(),
  // facts with no place in the owner's own form: staff fill them in from the ad or a call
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
}).refine((v) => v.floor === null || v.totalFloors === null || v.floor <= v.totalFloors, { path: ["floor"], message: "The floor can't be above the top floor" });


export const photoSchema = z.object({ id: z.uuid(), photoId: z.uuid() });
export const mediaSchema = z.object({ id: z.uuid(), mediaId: z.uuid() });
