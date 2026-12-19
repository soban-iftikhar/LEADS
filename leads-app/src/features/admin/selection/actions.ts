"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { madeListingMessage, makeProspectListing } from "@/server/modules/admin/prospect-listing";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { sendSellerForm } from "@/server/modules/forms/seller";
import { inviteSellers } from "@/server/modules/admin/selection";

/** Invite (New only): starts outreach to each property's seller. */
export const inviteProperties = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "selection:update", async ({ ids }, actor) => {
  const r = await inviteSellers(actor, ids);
  refreshAdminViews();
  if (!r.invited) return failed(r.waiting ? "This seller already has an invite they haven't answered." : r.stopped ? "This seller is on the do-not-contact list." : r.noNumber ? "We don't have the seller's number for that property yet." : "Already invited.");
  const skipped = [r.noNumber && `${r.noNumber} without a number`, r.stopped && `${r.stopped} do not contact`, r.waiting && `${r.waiting} with an invite already waiting`].filter(Boolean).join(", ");
  return done(`${r.invited === 1 ? "Invite" : `${r.invited} invites`} on the way${skipped ? ` · skipped ${skipped}` : ""}`);
});

/** Send form (DR-63): a link where the seller fills in what their ad left out. */
export const sendFormAction = adminAction(z.object({ prospectId: z.uuid() }), "selection:update", async ({ prospectId }, actor) => {
  await sendSellerForm(actor, prospectId);
  refreshAdminViews();
  return done("The form is on its way to the seller");
});

/** Make listing (DR-59): the seller agreed, so their ad becomes a listing in the Review queue. */
export const makeListingAction = adminAction(z.object({ prospectId: z.uuid() }), "selection:update", async ({ prospectId }, actor) => {
  const made = await makeProspectListing(actor, prospectId);
  refreshAdminViews();
  return done(madeListingMessage(made));
});
