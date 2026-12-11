"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { decideReply, undoReply } from "@/server/modules/admin/replies";
import { MEANING_OPTIONS } from "./meanings";
import { decideSchema, undoSchema } from "./schema";

export const decideReplyAction = adminAction(decideSchema, "replies:update", async ({ messageId, meaning }, actor) => {
  await decideReply(actor, messageId, meaning);
  refreshAdminViews();
  return done(MEANING_OPTIONS.find((o) => o.value === meaning)?.done ?? "Saved", { undo: true });
});

export const undoReplyAction = adminAction(undoSchema, "replies:update", async ({ messageId }, actor) => {
  await undoReply(actor, messageId);
  refreshAdminViews();
  return done("Back in the inbox");
});
