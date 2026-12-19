"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { addOrder, editOrder, payCashback } from "@/server/modules/admin/orders";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const orderSchema = z.union([
  z.object({ id: z.uuid(), endsOn: z.iso.date("Pick a day"), leadCount: z.coerce.number({ error: "Leads must be a number" }).int("Leads must be a whole number").min(1, "At least 1 lead").max(1000, "At most 1000 leads") }),
  z.object({ id: z.undefined().optional(), listingId: z.uuid("Pick a listing"), planId: z.uuid("Pick a package") }),
]);

export const saveOrderAction = adminAction(orderSchema, (i) => (i.id ? "packages:update" : "packages:create"), async (input, actor) => {
  if ("endsOn" in input) await editOrder(actor, input.id, input.endsOn, input.leadCount);
  else await addOrder(actor, input.listingId, input.planId);
  refreshAdminViews();
  return done("endsOn" in input ? "Order saved" : "Order added. Confirm it under Payments when the money is in.");
});

/** Cashback paid: the money for missed leads went out (bank or wallet); the customer is told. */
export const payCashbackAction = adminAction(z.object({ orderId: z.uuid(), reference: z.string().trim().max(120, "Keep it under 120 characters").default("") }), "packages:update", async ({ orderId, reference }, actor) => {
  const amount = await payCashback(actor, orderId, reference);
  refreshAdminViews();
  return done(`Cashback of ${amount} marked as paid · the customer was told`);
});
