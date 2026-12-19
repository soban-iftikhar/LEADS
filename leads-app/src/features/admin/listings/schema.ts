import { z } from "zod";
import { TYPE_SLUGS } from "@/lib/property-types";
import { FLOOR_MESSAGE, factShape, floorFits } from "@/server/modules/listings/facts";
import { category, sizeUnit } from "@/server/modules/listings/schema";

export const listingSchema = z.object({
  id: z.uuid().optional(),
  customerId: z.uuid("Pick a customer").optional(),
  category,
  subType: z.union([z.enum(TYPE_SLUGS), z.literal("")], { error: "Pick a property type from the list" }).default(""),
  sizeValue: z.string().trim().regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter the size as a number, like 10 or 7.5"),
  sizeUnit,
  localityId: z.uuid("Pick an area"),
  pricePkr: z.coerce.number({ error: "Price is needed" }).int().min(1000, "Price is needed").max(100_000_000_000),
  addressText: z.string().trim().max(200).optional(),
  ownerName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(4000, "At most 4000 characters").optional(),
  state: z.string().max(20).optional(),
  /** Why, when it goes to Needs info or Rejected: the customer reads this. */
  stateNote: z.string().trim().max(300, "At most 300 characters").optional(),
  // rooms, floors, parking and the rest; what doesn't fit the type is cleared when saved
  ...factShape,
}).refine(floorFits, { path: ["floor"], message: FLOOR_MESSAGE });

export const photoSchema = z.object({ id: z.uuid(), photoId: z.uuid() });
export const mediaSchema = z.object({ id: z.uuid(), mediaId: z.uuid() });
