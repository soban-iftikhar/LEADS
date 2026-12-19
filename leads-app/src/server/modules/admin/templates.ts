import "server-only";
import type { IconName } from "@/components/ui/icons";
import type { Prisma, TemplateLanguage, TemplatePurpose } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type Row, type StatSet } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { SENT } from "@/server/modules/messaging/rules";
import { filterWhere, has, oneOf, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, tabCounts } from "./lists";

/** WhatsApp message templates (ADMIN_BUILD 6.5), config.message_templates. */

export const PURPOSE: Record<TemplatePurpose, string> = {
  BUYER_CAMPAIGN: "Buyer outreach",
  PROSPECT_SELLER: "Seller invite",
  FOLLOW_UP: "Follow-up",
  FORM_LINK: "Form link",
  LEAD_DELIVERED: "Customer",
};
/** What the outreach worker sends templates for. */
const SENDABLE: TemplatePurpose[] = ["BUYER_CAMPAIGN", "PROSPECT_SELLER", "FOLLOW_UP"];
const META: Record<string, { label: string; tone: PillTone }> = {
  APPROVED: { label: "Approved", tone: "ok" },
  PENDING: { label: "Pending", tone: "info" },
  REJECTED: { label: "Rejected", tone: "warn" },
};

const LANGUAGE: Record<TemplateLanguage, string> = { EN: "English", ROMAN_UR: "Roman Urdu" };

const FILTERS: FilterMap<Prisma.MessageTemplateWhereInput> = {
  purpose: (v) => when(oneOf(v, Object.keys(PURPOSE) as TemplatePurpose[]), (purpose) => ({ purpose })),
  language: (v) => when(oneOf(v, Object.keys(LANGUAGE) as TemplateLanguage[]), (language) => ({ language })),
  active: (v) => yesNo<Prisma.MessageTemplateWhereInput>(v, { active: true }, { active: false }),
};

const where = (p: ListParams, tab = p.tab): Prisma.MessageTemplateWhereInput => ({
  AND: [
    archiveScope(tab),
    META[tab.toUpperCase()] ? { metaStatus: tab.toUpperCase() } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ key: has(p.q) }, { body: has(p.q) }, { waTemplateName: has(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.MessageTemplateOrderByWithRelationInput> = {
  name: (d) => ({ key: d }),
  purpose: (d) => ({ purpose: d }),
  language: (d) => ({ language: d }),
  meta: (d) => ({ metaStatus: d }),
  status: (d) => ({ active: d }),
};

export async function listTemplates(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.messageTemplate.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { key: "asc" }, { id: "asc" }), ...pageWindow(p, take) }),
    prisma.messageTemplate.count({ where: where(p) }),
    tabCounts(["all", "approved", "pending", "rejected", "archived"], (t) => prisma.messageTemplate.count({ where: where(p, t) })),
  ]);
  const sent = await prisma.message.groupBy({ by: ["templateId"], where: { templateId: { in: rows.map((r) => r.id) }, direction: "OUT", status: { in: SENT } }, _count: { _all: true } });
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("TP", r.id),
          name: r.key,
          purpose: PURPOSE[r.purpose],
          language: LANGUAGE[r.language],
          body: r.body,
          waName: r.waTemplateName,
          sent: sent.find((s) => s.templateId === r.id)?._count._all ?? 0,
          meta: META[r.metaStatus] ?? { label: r.metaStatus, tone: "neutral" },
          status: r.active ? { label: "Active", tone: "ok" } : { label: "Blocked", tone: "warn" },
        },
        toggle: { on: r.active, confirm: { title: `Block ${r.key}?`, text: "It won't be used for new messages until you set it to Active again.", label: "Block" } },
        values: { key: r.key, purpose: r.purpose, language: r.language, body: r.body, waTemplateName: r.waTemplateName ?? "", metaStatus: r.metaStatus },
      }),
    ),
  };
}

const PURPOSE_ICON: Record<TemplatePurpose, IconName> = { BUYER_CAMPAIGN: "send", PROSPECT_SELLER: "house", FOLLOW_UP: "refresh", FORM_LINK: "doc", LEAD_DELIVERED: "tray" };

export async function templateStats(): Promise<StatSet> {
  const live = notArchived();
  const n = (w: Prisma.MessageTemplateWhereInput) => prisma.messageTemplate.count({ where: { ...live, ...w } });
  const [purposes, on, off, approved, pending, rejected, sent] = await Promise.all([
    prisma.messageTemplate.groupBy({ by: ["purpose"], where: live, _count: true }),
    n({ active: true }),
    n({ active: false }),
    n({ metaStatus: "APPROVED" }),
    n({ metaStatus: "PENDING" }),
    n({ metaStatus: "REJECTED" }),
    prisma.message.count({ where: { templateId: { not: null }, direction: "OUT", status: { in: SENT } } }),
  ]);
  return {
    total: { label: "Total templates", value: on + off, icon: "doc" },
    // Form link and Customer have no sender yet, so they only show when a template of theirs exists
    types: (Object.keys(PURPOSE) as TemplatePurpose[]).filter((p) => SENDABLE.includes(p) || purposes.some((x) => x.purpose === p)).map((p) => ({ label: PURPOSE[p], value: purposes.find((x) => x.purpose === p)?._count ?? 0, icon: PURPOSE_ICON[p] })),
    ends: onOff(on, off),
    more: [
      { label: "Approved by Meta", value: approved, icon: "shield", tone: "ok" },
      { label: "Pending at Meta", value: pending, icon: "clock", tone: "info" },
      { label: "Rejected by Meta", value: rejected, icon: "x", tone: "warn" },
      { label: "Messages sent", value: sent, icon: "msg" },
    ],
  };
}

export async function setTemplatesActive(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.messageTemplate.updateMany({ where: { id: { in: ids }, active: !on }, data: { active: on } });
    if (count) await audit(tx, { actorId: actor.id, action: "template.updated", entity: "messageTemplate", entityId: ids.length === 1 ? ids[0] : null, after: { ids, active: on }, summary: `Turned ${on ? "on" : "off"} ${count === 1 ? "a template" : `${count} templates`}`, ip: actor.ip });
    return count;
  });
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

/** For the numbers per filter. */
export const countTemplates = (p: ListParams) => prisma.messageTemplate.count({ where: where(p) });

/** The edit page's values. */
export async function templateForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.messageTemplate.findFirst({ where: { id, ...notArchived() } });
  return r && { key: r.key, purpose: r.purpose, language: r.language, body: r.body, waTemplateName: r.waTemplateName ?? "", metaStatus: r.metaStatus };
}
