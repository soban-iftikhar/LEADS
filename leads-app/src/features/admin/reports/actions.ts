"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { upholdReports } from "@/server/modules/admin/reports";

/** Uphold (open reports): the lead goes back to the customer's package. */
export const upholdReportsAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "reports:approve", async ({ ids }, actor) => {
  const n = await upholdReports(actor, ids);
  refreshAdminViews();
  if (!n) return failed("That report was already decided.");
  return done(n === 1 ? "Lead returned to the package" : `${n} leads returned to their packages`);
});
