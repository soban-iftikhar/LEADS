"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { editLead } from "@/server/modules/admin/leads";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const leadSchema = z.object({
  id: z.uuid(),
  buyerName: z.string().trim().min(2, "Buyer is needed").max(80),
  stage: z.enum(["NEW", "CONTACTED", "VIEWING", "CLOSED_WON", "CLOSED_LOST"]),
  timeline: z.string().trim().max(80).optional(),
  note: z.string().trim().max(2000, "At most 2000 characters").optional(),
});

export const saveLeadAction = adminAction(leadSchema, "leads:update", async (input, actor) => {
  await editLead(actor, input);
  refreshAdminViews();
  return done("Lead saved");
});
