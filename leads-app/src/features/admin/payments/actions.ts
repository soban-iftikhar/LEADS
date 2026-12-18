"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { confirmPayments, editPaymentReference, recordPayment } from "@/server/modules/admin/payments";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

/** Confirm a pending transfer: the package starts and the customer is told. */
export const confirmPaymentsAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(20) }), "packages:update", async ({ ids }, actor) => {
  const n = await confirmPayments(actor, ids);
  refreshAdminViews();
  return done(n === 1 ? "Payment confirmed · package started" : `${n} payments confirmed`);
});

const reference = z.string().trim().max(120).default("");
const paymentSchema = z.union([z.object({ id: z.uuid(), reference }), z.object({ id: z.undefined().optional(), orderId: z.uuid("Pick an order"), reference })]);

/** Change a payment's bank reference, or record money that came in outside the app (create). */
export const savePaymentAction = adminAction(paymentSchema, "packages:update", async (input, actor) => {
  if ("orderId" in input) {
    await recordPayment(actor, input.orderId, input.reference);
    refreshAdminViews();
    return done("Payment recorded · package started");
  }
  await editPaymentReference(actor, input.id, input.reference);
  refreshAdminViews();
  return done("Payment saved");
});
