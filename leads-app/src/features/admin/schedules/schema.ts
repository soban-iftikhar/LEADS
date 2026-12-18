import { z } from "zod";
import { CRAWL_TYPES, WINDOWS } from "@/lib/admin/schedule";

const TYPES = CRAWL_TYPES.map((t) => t.value) as [string, ...string[]];

/** A schedule (DR-61): which sources, what to crawl, how much, and how often. Empty means "all". */
export const scheduleSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(60),
  portals: z.string().regex(/^[a-z0-9,-]*$/).max(200),
  city: z.string().trim().max(60),
  category: z.union([z.enum(TYPES), z.literal("")]),
  purpose: z.enum(["", "sale", "rent"]),
  maxListings: z.union([
    z.literal(""),
    z.coerce.number({ error: "Enter a number" }).int("Whole numbers only").min(1, "At least 1").max(5000, "At most 5,000 per source"),
  ]),
  window: z.enum(WINDOWS.map((w) => w.value) as [string, ...string[]]),
  repeat: z.enum(["EVERY_2H", "EVERY_3H", "EVERY_6H", "DAILY_3AM"]),
  status: z.enum(["on", "off"]),
});
