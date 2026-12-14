import { z } from "zod";
import { SITE_KEYS } from "@/lib/site-content/pages";

/** Sections that changed. Their values are checked against the section's own fields in the service. */
export const websiteSchema = z.object({
  changes: z.array(z.object({ page: z.enum(SITE_KEYS), section: z.string().max(40), values: z.record(z.string(), z.unknown()) })).min(1, "Nothing changed").max(80),
});
export type WebsiteChanges = z.infer<typeof websiteSchema>["changes"];
