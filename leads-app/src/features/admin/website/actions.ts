"use server";

import { done } from "@/lib/admin/action-result";
import { brandingSchema, contactSchema, homepageSchema, pageSchema } from "@/lib/site/content";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveContent, savePage } from "@/server/modules/site/service";
import { z } from "zod";

export const savePageAction = adminAction(
  pageSchema,
  async (input, actor) => {
    const r = await savePage(actor, input);
    refreshAdminViews();
    return done(r.created ? "Page added" : "Page saved");
  },
  (input) => (input.id ? "website:edit" : "website:create"),
);

export const saveHomepageAction = adminAction(homepageSchema, async (input, actor) => {
  await saveContent(actor, "site.homepage", input);
  return done("Homepage saved. It's live now.");
}, "website:edit");

export const saveBrandingAction = adminAction(z.object({ branding: brandingSchema, contact: contactSchema }), async ({ branding, contact }, actor) => {
  await saveContent(actor, "site.branding", branding);
  await saveContent(actor, "site.contact", contact);
  return done("Branding and contact saved. They're live now.");
}, "website:edit");
