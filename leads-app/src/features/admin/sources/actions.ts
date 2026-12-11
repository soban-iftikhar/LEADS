"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { runNow, saveSource } from "@/server/modules/admin/sources";
import { sourceSchema } from "./schema";

export const runNowAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(20) }), "crawl:run", async ({ ids }, actor) => {
  const n = await runNow(actor, ids);
  refreshAdminViews();
  return n ? done("Crawl started") : failed("That source is off. Turn it on first.");
});

export const saveSourceAction = adminAction(sourceSchema, "crawl:update", async (input, actor) => {
  await saveSource(actor, input);
  refreshAdminViews();
  return done("Source saved");
});
