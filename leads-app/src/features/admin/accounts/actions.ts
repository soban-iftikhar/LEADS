"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { toggleSuspension } from "@/server/modules/admin/accounts";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

/** Suspend / Reactivate. Undo runs it again, which flips it back. */
export const toggleSuspensionAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "users:update", async ({ ids }, actor) => {
  const r = await toggleSuspension(actor, ids);
  refreshAdminViews();
  if (!r.suspended && !r.reactivated) return failed("We couldn't find that account.");
  return done(r.suspended && !r.reactivated ? "Account suspended" : r.reactivated && !r.suspended ? "Account reactivated" : "Accounts updated", { undo: true });
});
