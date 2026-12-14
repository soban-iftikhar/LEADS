"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews, refreshWebsite } from "@/server/modules/admin/refresh";
import { saveWebsite } from "@/server/modules/admin/website";
import { websiteSchema } from "./schema";

export const saveWebsiteAction = adminAction(websiteSchema, "website:update", async ({ changes }, actor) => {
  await saveWebsite(actor, changes);
  refreshAdminViews();
  refreshWebsite();
  return done("Saved. The website shows it now.");
});
