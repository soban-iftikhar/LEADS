"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveTemplate } from "@/server/modules/admin/templates";
import { templateSchema } from "./schema";

export const saveTemplateAction = adminAction(templateSchema, (i) => (i.id ? "campaigns:update" : "campaigns:create"), async (input, actor) => {
  const r = await saveTemplate(actor, input);
  refreshAdminViews();
  return done(r.created ? "Template added" : "Template saved");
});
