"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveSchedule } from "@/server/modules/admin/schedules";
import { scheduleSchema } from "./schema";

export const saveScheduleAction = adminAction(scheduleSchema, "crawl:update", async (input, actor) => {
  const r = await saveSchedule(actor, input);
  refreshAdminViews();
  return done(r.created ? "Schedule added" : "Schedule saved");
});
