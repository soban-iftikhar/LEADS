"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { editCampaignMatch, startCampaign } from "@/server/modules/admin/campaigns";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const match = {
  priceWindow: z.coerce.number().int().min(5, "Pick a price range").max(100),
  radiusKm: z.coerce.number().min(0.5, "Pick a distance").max(50),
  sameType: z.enum(["yes", "no"]).transform((v) => v === "yes"),
};

const campaignSchema = z.union([
  z.object({ id: z.uuid(), ...match }),
  z.object({ id: z.undefined().optional(), orderId: z.uuid("Pick a package"), ...match }),
]);

/** New campaign (DR-58), or a change to how wide a running one looks. */
export const saveCampaignAction = adminAction(campaignSchema, (i) => (i.id ? "campaigns:update" : "campaigns:create"), async (input, actor) => {
  const m = { priceWindow: input.priceWindow, radiusKm: input.radiusKm, sameType: input.sameType };
  if (!("orderId" in input)) {
    await editCampaignMatch(actor, input.id, m);
    refreshAdminViews();
    return done("Saved. The next people it picks follow these settings.");
  }
  await startCampaign(actor, input.orderId, m);
  refreshAdminViews();
  return done("Campaign started. It picks its first buyers within a minute.");
});
