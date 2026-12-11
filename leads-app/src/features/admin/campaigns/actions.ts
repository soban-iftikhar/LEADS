"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { toggleCampaigns } from "@/server/modules/admin/campaigns";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

/** Pause / Resume (not for finished campaigns). Undo runs it again, which flips it back. */
export const toggleCampaignsAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "campaigns:run", async ({ ids }, actor) => {
  const r = await toggleCampaigns(actor, ids);
  refreshAdminViews();
  if (!r.paused && !r.resumed) return failed("Finished campaigns can't be paused or resumed.");
  return done(r.paused && !r.resumed ? "Campaign paused" : r.resumed && !r.paused ? "Campaign resumed" : "Campaigns updated", { undo: true });
});
