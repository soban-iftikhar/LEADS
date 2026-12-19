import { z } from "zod";
import { propertyType, TYPE_SLUGS } from "@/lib/property-types";
import { FLOOR_MESSAGE, factShape, floorFits } from "@/server/modules/listings/facts";
import { sizeUnit } from "@/server/modules/listings/schema";

/** What a seller sends from the form behind our WhatsApp message (DR-63). Every value is text; empty means they left it out. */
const answers = z.object({
  name: z.string().trim().max(80, "At most 80 characters").default(""),
  subType: z.enum(TYPE_SLUGS, { error: "Pick the kind of property" }),
  pricePkr: z.coerce.number({ error: "Enter the price in rupees" }).int("Enter the price in whole rupees").min(1000, "Enter the price in rupees").max(100_000_000_000, "That price is too high"),
  sizeValue: z.string().trim().regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter the size as a number, like 10 or 7.5").refine((v) => Number(v) > 0, "Enter the size"),
  sizeUnit,
  localityId: z.uuid("Pick the area"),
  addressText: z.string().trim().max(200, "At most 200 characters").default(""),
  description: z.string().trim().max(2000, "At most 2000 characters").default(""),
  ...factShape,
});

/** Saved as form_submissions.data and read back when the listing is made. */
export type SellerAnswers = z.infer<typeof answers>;

const isHome = (slug: string) => ["HOUSE", "FLAT"].includes(propertyType(slug)?.form ?? "");

export const sellerFormSchema = answers
  .extend({ agree: z.literal("yes", { error: "Please agree so we can list your property" }) })
  .refine(floorFits, { path: ["floor"], message: FLOOR_MESSAGE })
  // buyers filter by these, so a home without them is hardly ever found
  .refine((v) => !isHome(v.subType) || v.bedrooms !== null, { path: ["bedrooms"], message: "How many bedrooms?" })
  .refine((v) => !isHome(v.subType) || v.bathrooms !== null, { path: ["bathrooms"], message: "How many bathrooms?" });
