"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { editVisit, renameBuyer } from "@/server/modules/admin/buyers";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

export const saveBuyerAction = adminAction(z.object({ id: z.uuid(), name: z.string().trim().min(2, "Name is needed").max(80) }), "buyers:update", async ({ id, name }, actor) => {
  await renameBuyer(actor, id, name);
  refreshAdminViews();
  return done("Buyer saved");
});

export const saveVisitAction = adminAction(z.object({ id: z.uuid(), status: z.enum(["REQUESTED", "CONFIRMED", "CANCELLED"]) }), "buyers:update", async ({ id, status }, actor) => {
  await editVisit(actor, id, status);
  refreshAdminViews();
  return done("Visit saved");
});
