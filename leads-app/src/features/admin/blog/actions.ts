"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { saveArticle } from "@/server/modules/admin/blog";
import { refreshAdminViews, refreshWebsite } from "@/server/modules/admin/refresh";
import { blogSchema } from "./schema";

export const saveArticleAction = adminAction(blogSchema, (i) => (i.id ? "website:update" : "website:create"), async (input, actor) => {
  const message = await saveArticle(actor, input);
  refreshAdminViews();
  refreshWebsite();
  return done(message);
});
