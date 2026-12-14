"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { saveContact } from "@/server/modules/admin/contacts";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { contactSchema } from "./schema";

export const saveContactAction = adminAction(contactSchema, (i) => (i.id ? "prospects:update" : "prospects:create"), async (input, actor) => {
  const r = await saveContact(actor, input);
  refreshAdminViews();
  return done(r.created ? "Contact added" : "Contact saved");
});
