"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { addLead, editLead } from "@/server/modules/admin/leads";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const rupees = (label: string) => z.union([z.literal("").transform(() => null), z.coerce.number({ error: `${label} must be a number` }).int().min(1000, `${label}: at least 1,000`).max(100_000_000_000)]).default(null);

const facts = {
  buyerName: z.string().trim().min(2, "Buyer is needed").max(80),
  budgetMin: rupees("Budget from"),
  budgetMax: rupees("Budget up to"),
  stage: z.enum(["NEW", "CONTACTED", "VIEWING", "CLOSED_WON", "CLOSED_LOST"]).default("NEW"),
  timeline: z.string().trim().max(80).optional(),
  note: z.string().trim().max(2000, "At most 2000 characters").optional(),
};

const budgetInOrder = (v: { budgetMin: number | null; budgetMax: number | null }) => v.budgetMin === null || v.budgetMax === null || v.budgetMin <= v.budgetMax;
const IN_ORDER = { path: ["budgetMax"], message: "Up to must be at least the From amount" };

const leadSchema = z.union([
  z.object({ id: z.uuid(), ...facts, followUpOn: z.union([z.literal(""), z.iso.date("Pick a day")]).optional() }).refine(budgetInOrder, IN_ORDER),
  z.object({ id: z.undefined().optional(), listingId: z.uuid("Pick a property"), phone: z.string().trim().min(10, "Enter the buyer's number").max(20), ...facts }).refine(budgetInOrder, IN_ORDER),
]);

/** Edit a lead, or add one a buyer gave us by phone (create). */
export const saveLeadAction = adminAction(leadSchema, (i) => (i.id ? "leads:update" : "leads:create"), async (input, actor) => {
  if ("listingId" in input) {
    await addLead(actor, input);
    refreshAdminViews();
    return done("Lead added · the customer has been told");
  }
  await editLead(actor, input);
  refreshAdminViews();
  return done("Lead saved");
});
