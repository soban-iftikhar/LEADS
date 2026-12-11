"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { saveGeneralSettings } from "@/server/modules/admin/general";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { generalSchema } from "./schema";

export const saveGeneralAction = adminAction(generalSchema, "settings:update", async (input, actor) => {
  const n = await saveGeneralSettings(actor, input);
  refreshAdminViews();
  return done(n ? "Settings saved" : "Nothing changed");
});
