"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { addOrder, editOrderEnd } from "@/server/modules/admin/orders";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const orderSchema = z.union([
  z.object({ id: z.uuid(), endsOn: z.iso.date("Pick a day") }),
  z.object({ id: z.undefined().optional(), listingId: z.uuid("Pick a listing"), planId: z.uuid("Pick a package") }),
]);

export const saveOrderAction = adminAction(orderSchema, (i) => (i.id ? "packages:update" : "packages:create"), async (input, actor) => {
  if ("endsOn" in input) await editOrderEnd(actor, input.id, input.endsOn);
  else await addOrder(actor, input.listingId, input.planId);
  refreshAdminViews();
  return done("endsOn" in input ? "Order saved" : "Order added. Confirm it under Payments when the money is in.");
});
