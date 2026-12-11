"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { saveApiKey, testApiKey } from "@/server/modules/admin/api-keys";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { apiKeySchema } from "./schema";

export const saveApiKeyAction = adminAction(apiKeySchema, "settings:update", async (input, actor) => {
  const r = await saveApiKey(actor, input);
  refreshAdminViews();
  return done(r.created ? "Key added" : input.key ? "Key replaced" : "Saved");
});

/** Test: one key at a time (the row button). */
export const testApiKeyAction = adminAction(z.object({ ids: z.array(z.uuid()).length(1) }), "settings:update", async ({ ids }, actor) => {
  const r = await testApiKey(actor, ids[0]);
  refreshAdminViews();
  return r.ok ? done(`Connected · answered in ${r.ms} ms`) : failed(`The provider ${r.detail}. Check or replace the key.`);
});
