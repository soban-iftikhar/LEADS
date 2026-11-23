import type { TemplateLanguage, TemplatePurpose } from "@prisma/client";
import type { SeedContext } from "./context";
import templates from "./templates.json";

/** WhatsApp templates, upserted by key. */
export async function seedTemplates({ prisma }: SeedContext) {
  for (const t of templates) {
    const data = { purpose: t.purpose as TemplatePurpose, language: t.language as TemplateLanguage, body: t.body, waTemplateName: t.waTemplateName ?? null, metaStatus: t.metaStatus, archivedAt: null };
    await prisma.messageTemplate.upsert({ where: { key: t.key }, create: { key: t.key, ...data }, update: data });
  }
  return templates.length;
}
