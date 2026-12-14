"use server";

import { decisionSchema, reasonSchema } from "@/features/admin/decision";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { decideReport } from "@/server/modules/admin/reports";

/** The lead goes back to the customer's package. */
export const acceptReportAction = adminAction(decisionSchema, "reports:approve", async ({ id, note }, actor) => {
  await decideReport(actor, id, true, note);
  refreshAdminViews();
  return done("Report accepted, the customer gets another lead");
});

export const rejectReportAction = adminAction(reasonSchema, "reports:approve", async ({ id, note }, actor) => {
  await decideReport(actor, id, false, note);
  refreshAdminViews();
  return done("Report rejected");
});
