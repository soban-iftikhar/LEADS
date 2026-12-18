"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { madeListingMessage, makeProspectListing } from "@/server/modules/admin/prospect-listing";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { decideReply, sellerOfReply, undoReply } from "@/server/modules/admin/replies";
import { optionsFor } from "./meanings";
import { decideSchema, undoSchema } from "./schema";

export const decideReplyAction = adminAction(decideSchema, "replies:update", async ({ messageId, meaning }, actor) => {
  const prospectId = await sellerOfReply(messageId);
  // a seller said yes: their listing is made from their portal ad, and it is decided in Review
  if (prospectId && meaning === "interested") {
    const made = await makeProspectListing(actor, prospectId, { messageId });
    refreshAdminViews();
    return done(madeListingMessage(made));
  }
  await decideReply(actor, messageId, meaning);
  refreshAdminViews();
  return done(optionsFor(!!prospectId).find((o) => o.value === meaning)?.done ?? "Saved", { undo: true });
});

export const undoReplyAction = adminAction(undoSchema, "replies:update", async ({ messageId }, actor) => {
  await undoReply(actor, messageId);
  refreshAdminViews();
  return done("Back in the inbox");
});
