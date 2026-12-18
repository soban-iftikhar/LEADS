"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { runSchedulesNow, saveSchedule } from "@/server/modules/admin/schedules";
import { scheduleSchema } from "./schema";

export const saveScheduleAction = adminAction(scheduleSchema, "crawl:update", async (input, actor) => {
  const r = await saveSchedule(actor, input);
  refreshAdminViews();
  return done(r.created ? "Schedule added" : "Schedule saved");
});

export const runScheduleNowAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(20) }), "crawl:run", async ({ ids }, actor) => {
  const n = await runSchedulesNow(actor, ids);
  refreshAdminViews();
  return n ? done("Crawl started. Follow it under Crawlers > Sources.") : failed("That schedule is blocked. Set it to Active first.");
});
