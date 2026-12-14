"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { supportDetails, toggleBuyers, toggleSupport, type SupportDetails } from "@/server/modules/admin/buyers";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

const idsSchema = z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) });
const idSchema = z.object({ id: z.uuid() });

/** Disable / Enable. Undo runs it again. */
export const toggleBuyersAction = adminAction(idsSchema, "buyers:update", async ({ ids }, actor) => {
  const r = await toggleBuyers(actor, ids);
  refreshAdminViews();
  if (!r.off && !r.on) return failed("We couldn't find that buyer.");
  return done(r.off && !r.on ? "Buyer disabled" : r.on && !r.off ? "Buyer enabled" : "Buyers updated", { undo: true });
});

/** Close / Reopen. Undo runs it again. */
export const toggleSupportAction = adminAction(idsSchema, "buyers:update", async ({ ids }, actor) => {
  const r = await toggleSupport(actor, ids);
  refreshAdminViews();
  if (!r.closed && !r.reopened) return failed("We couldn't find that message.");
  return done(r.closed ? "Closed" : "Reopened", { undo: true });
});

export const supportDetailsAction = adminAction<typeof idSchema, SupportDetails>(idSchema, "buyers:view", async ({ id }) => done("", { data: await supportDetails(id) }));
