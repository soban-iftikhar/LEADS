"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { savePackage } from "@/server/modules/admin/packages";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { packageSchema } from "./schema";

export const savePackageAction = adminAction(packageSchema, "settings:update", async (input, actor) => {
  const r = await savePackage(actor, input);
  refreshAdminViews();
  return done(r.created ? "Package added" : "Package saved");
});
