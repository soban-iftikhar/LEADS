"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { canTest, saveApiKey, testApiKey } from "@/server/modules/admin/api-keys";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { apiKeySchema } from "./schema";

export const saveApiKeyAction = adminAction(apiKeySchema, "settings:update", async (input, actor) => {
  const r = await saveApiKey(actor, input);
  // a new key is tried at once, so the status says what the provider said
  const tried = input.key && canTest(input.service) ? await testApiKey(actor, r.id) : null;
  refreshAdminViews();
  const what = r.created ? "Key added" : input.key ? "Key replaced" : "Saved";
  return done(tried ? `${what} · ${tried.ok ? "connected" : `the provider ${tried.detail}`}` : what);
});

/** Test: one key at a time (the row button). */
export const testApiKeyAction = adminAction(z.object({ ids: z.array(z.uuid()).length(1) }), "settings:update", async ({ ids }, actor) => {
  const r = await testApiKey(actor, ids[0]);
  refreshAdminViews();
  return r.ok ? done(`Connected · answered in ${r.ms} ms`) : failed(`The provider ${r.detail}. Check or replace the key.`);
});
