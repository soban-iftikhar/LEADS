"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { markErrorFixed } from "@/server/modules/admin/health";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

export const markFixedAction = adminAction(z.object({ id: z.uuid() }), "settings:update", async ({ id }, actor) => {
  await markErrorFixed(actor, id);
  refreshAdminViews();
  return done("Marked fixed");
});
