"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { decideDuplicate, undoDuplicate } from "@/server/modules/admin/duplicates";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { decideSchema, undoSchema } from "./schema";

export const decideDuplicateAction = adminAction(decideSchema, "selection:update", async ({ id, verdict }, actor) => {
  await decideDuplicate(actor, id, verdict);
  refreshAdminViews();
  return done(verdict === "SAME" ? "Marked as the same property" : "Marked as different properties", { undo: true });
});

export const undoDuplicateAction = adminAction(undoSchema, "selection:update", async ({ id }, actor) => {
  await undoDuplicate(actor, id);
  refreshAdminViews();
  return done("Back in the queue");
});
