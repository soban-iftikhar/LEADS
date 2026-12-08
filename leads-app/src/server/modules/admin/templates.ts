import "server-only";
import type { Prisma, TemplateLanguage, TemplatePurpose } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type PillTone, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/** WhatsApp message templates (ADMIN_BUILD 6.5), config.message_templates. */

export const PURPOSE: Record<TemplatePurpose, string> = {
  BUYER_CAMPAIGN: "Buyer outreach",
  PROSPECT_SELLER: "Seller invite",
  FOLLOW_UP: "Follow-up",
  FORM_LINK: "Form link",
  LEAD_DELIVERED: "Customer",
};
const META: Record<string, { label: string; tone: PillTone }> = {
  APPROVED: { label: "Approved", tone: "ok" },
  PENDING: { label: "Pending", tone: "info" },
  REJECTED: { label: "Rejected", tone: "warn" },
};

const where = (p: ListParams, tab = p.tab): Prisma.MessageTemplateWhereInput => ({
  ...archiveScope(tab),
  ...(META[tab.toUpperCase()] ? { metaStatus: tab.toUpperCase() } : {}),
  ...(p.filter !== "all" ? { purpose: p.filter.toUpperCase() as TemplatePurpose } : {}),
  ...(p.q ? { OR: [{ key: { contains: p.q, mode: "insensitive" } }, { body: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.MessageTemplateOrderByWithRelationInput> = {
  template: (d) => ({ key: d }),
  meta: (d) => ({ metaStatus: d }),
};

export async function listTemplates(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", "approved", "pending", "rejected", "archived"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.messageTemplate.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { key: "asc" }, { id: "asc" }), ...pageWindow(p.page, take) }),
    prisma.messageTemplate.count({ where: where(p) }),
    ...tabs.map((t) => prisma.messageTemplate.count({ where: where(p, t) })),
  ]);
  const sent = await prisma.message.groupBy({ by: ["templateId"], where: { templateId: { in: rows.map((r) => r.id) }, direction: "OUT" }, _count: { _all: true } });
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          template: { a: r.key, b: `${PURPOSE[r.purpose]} · ${r.language === "EN" ? "English" : "Roman Urdu"}` },
          sent: sent.find((s) => s.templateId === r.id)?._count._all ?? 0,
          meta: META[r.metaStatus] ?? { label: r.metaStatus, tone: "neutral" },
        },
        values: { key: r.key, purpose: r.purpose, language: r.language, body: r.body, waTemplateName: r.waTemplateName ?? "", metaStatus: r.metaStatus },
      }),
    ),
  };
}

export type TemplateInput = { id?: string; key: string; purpose: TemplatePurpose; language: TemplateLanguage; body: string; waTemplateName?: string; metaStatus: "PENDING" | "APPROVED" | "REJECTED" };

export async function saveTemplate(actor: AdminActor, input: TemplateInput): Promise<{ created: boolean }> {
  const clash = await prisma.messageTemplate.findFirst({ where: { key: input.key, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) throw conflict("A template with this name already exists.", { key: "A template with this name already exists." });
  const data = { key: input.key, purpose: input.purpose, language: input.language, body: input.body, waTemplateName: input.waTemplateName || null, metaStatus: input.metaStatus };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      if (!(await tx.messageTemplate.findUnique({ where: { id: input.id }, select: { id: true } }))) throw notFound("We couldn't find that template.");
      await tx.messageTemplate.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "template.updated", entity: "messageTemplate", entityId: input.id, after: data, summary: `Edited template ${input.key}`, ip: actor.ip });
      return { created: false };
    }
    const row = await tx.messageTemplate.create({ data });
    await audit(tx, { actorId: actor.id, action: "template.created", entity: "messageTemplate", entityId: row.id, after: data, summary: `Added template ${input.key}`, ip: actor.ip });
    return { created: true };
  });
}
