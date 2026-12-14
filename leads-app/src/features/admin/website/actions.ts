"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveWebsiteDetails } from "@/server/modules/admin/website";
import { websiteSchema } from "./schema";

export const saveWebsiteAction = adminAction(websiteSchema, "website:update", async (input, actor) => {
  const n = await saveWebsiteDetails(actor, input);
  refreshAdminViews();
  return done(n ? "Saved. The website shows it now." : "Nothing changed");
});
