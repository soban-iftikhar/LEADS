"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews, refreshTheme } from "@/server/modules/admin/refresh";
import { saveTheme } from "@/server/modules/admin/website";
import { themeSchema } from "./schema";

export const saveThemeAction = adminAction(themeSchema, "website:update", async (theme, actor) => {
  await saveTheme(actor, theme);
  refreshAdminViews();
  refreshTheme();
  return done("Saved. Every page uses these colours now.");
});
