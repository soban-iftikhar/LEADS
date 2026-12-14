"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { confirmPayments, editPaymentReference } from "@/server/modules/admin/payments";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

/** Confirm a pending transfer: the package starts and the customer is told. */
export const confirmPaymentsAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(20) }), "packages:update", async ({ ids }, actor) => {
  const n = await confirmPayments(actor, ids);
  refreshAdminViews();
  return done(n === 1 ? "Payment confirmed · package started" : `${n} payments confirmed`);
});

export const savePaymentAction = adminAction(z.object({ id: z.uuid(), reference: z.string().trim().max(120).default("") }), "packages:update", async ({ id, reference }, actor) => {
  await editPaymentReference(actor, id, reference);
  refreshAdminViews();
  return done("Payment saved");
});
