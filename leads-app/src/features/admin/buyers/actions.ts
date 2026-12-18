"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { addBuyer, editVisit, renameBuyer } from "@/server/modules/admin/buyers";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const name = z.string().trim().min(2, "Name is needed").max(80);
const buyerSchema = z.union([z.object({ id: z.uuid(), name }), z.object({ id: z.undefined().optional(), name, phone: z.string().trim().min(10, "Enter their WhatsApp number").max(20) })]);

/** Rename a buyer, or add one by phone (create). */
export const saveBuyerAction = adminAction(buyerSchema, (i) => (i.id ? "buyers:update" : "buyers:create"), async (input, actor) => {
  if ("phone" in input) {
    await addBuyer(actor, input.name, input.phone);
    refreshAdminViews();
    return done("Buyer added · they sign in on the buyer site with this number");
  }
  await renameBuyer(actor, input.id, input.name);
  refreshAdminViews();
  return done("Buyer saved");
});

export const saveVisitAction = adminAction(z.object({ id: z.uuid(), status: z.enum(["REQUESTED", "CONFIRMED", "CANCELLED"]) }), "buyers:update", async ({ id, status }, actor) => {
  await editVisit(actor, id, status);
  refreshAdminViews();
  return done("Visit saved");
});
