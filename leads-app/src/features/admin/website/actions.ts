"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews, refreshWebsite } from "@/server/modules/admin/refresh";
import { saveWebsite } from "@/server/modules/admin/website";
import { SITE, SITE_NAME } from "@/lib/site-content/pages";
import { websiteSchema } from "./schema";

export const saveWebsiteAction = adminAction(websiteSchema, "website:update", async ({ changes }, actor) => {
  await saveWebsite(actor, changes);
  refreshAdminViews();
  refreshWebsite();
  return done(`Saved. The ${SITE_NAME[SITE[changes[0]!.page].site].toLowerCase()} shows it now.`);
});
