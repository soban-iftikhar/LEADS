import "server-only";
import type { Prisma } from "@prisma/client";
import { describeAction, entitiesOf, SECTION_OF } from "@/lib/admin/activity";
import { pageWindow, shortRef, type ListParams, type ListResult, type RecordDetails, type Row, type StatSet } from "@/lib/admin/resource";
import { formatStamp } from "@/lib/format";
import { byLabel } from "@/lib/options";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { notFound } from "@/server/http/errors";
import { days, filterWhere, has, refSearch, when, type FilterMap } from "./filters";
import { weekAgo } from "./lists";
import { startOfToday } from "./periods";

/** Activity log (ADMIN_BUILD 6.9): everything that changed, read only. */

const SYSTEM = "system";
const FILTERS: FilterMap<Prisma.AuditLogWhereInput> = {
  section: (v) => ({ entity: { in: entitiesOf(v) } }),
  who: (v) => (v === SYSTEM ? { actorUserId: null } : /^[0-9a-f-]{36}$/i.test(v) ? { actorUserId: v } : null),
  action: (v) => ({ action: has(v) }),
  when: (v) => when(days(v), (createdAt) => ({ createdAt })),
};

const where = (p: ListParams): Prisma.AuditLogWhereInput => ({ AND: [...filterWhere(p, FILTERS), p.q ? { OR: [{ summary: has(p.q) }, { action: has(p.q) }, ...refSearch(p.q)] } : {}] });

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.AuditLogOrderByWithRelationInput> = {
  when: (d) => ({ createdAt: d }),
  action: (d) => ({ action: d }),
};

const HIDDEN = "LEADS admin"; // the super admin is never named (DR-48)

export async function listActivity(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "desc" }), ...pageWindow(p, take) }),
    prisma.auditLog.count({ where: where(p) }),
  ]);
  // audit rows keep only the actor's id; names are looked up for this page
  const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])))] } }, select: { id: true, fullName: true, isSuperAdmin: true } });
  return {
    total,
    counts: {},
    rows: rows.map((r): Row => {
      const a = actors.find((x) => x.id === r.actorUserId);
      return {
        id: r.id,
        cells: {
          id: shortRef("AC", r.id),
          when: formatStamp(r.createdAt.toISOString()),
          who: a ? (a.isSuperAdmin ? HIDDEN : a.fullName) : "System",
          section: SECTION_OF[r.entity] ?? r.entity,
          action: describeAction(r.action),
          what: r.summary ?? describeAction(r.action),
        },
      };
    }),
  };
}

/** Everyone who has changed something, for the filter. */
export async function activityPeople() {
  const ids = await prisma.auditLog.findMany({ where: { actorUserId: { not: null } }, distinct: ["actorUserId"], select: { actorUserId: true } });
  const people = await prisma.user.findMany({ where: { id: { in: ids.map((r) => r.actorUserId!) }, isSuperAdmin: false }, select: { id: true, fullName: true, email: true } });
  return byLabel([{ value: SYSTEM, label: "System" }, ...people.map((u) => ({ value: u.id, label: u.fullName || u.email }))]);
}

export async function activityStats(): Promise<StatSet> {
  const n = (w: Prisma.AuditLogWhereInput) => prisma.auditLog.count({ where: w });
  const [all, system, deleted, today, week, people] = await Promise.all([
    n({}),
    n({ actorUserId: null }),
    n({ action: { in: ["record.archived", "user.deleted", "buyer.deleted"] } }),
    n({ createdAt: { gte: startOfToday() } }),
    n({ createdAt: { gte: weekAgo() } }),
    prisma.auditLog.findMany({ where: { createdAt: { gte: weekAgo() }, actorUserId: { not: null } }, distinct: ["actorUserId"], select: { actorUserId: true } }),
  ]);
  return {
    total: { label: "Total changes", value: all, icon: "list" },
    types: [
      { label: "By people", value: all - system, icon: "people", tone: "acc" },
      { label: "By the system", value: system, icon: "gear" },
    ],
    ends: [
      { label: "Today", value: today, icon: "clock", tone: "info" },
      { label: "Last 7 days", value: week, icon: "cal" },
    ],
    more: [
      { label: "People this week", value: people.length, icon: "people" },
      { label: "Deletes", value: deleted, icon: "trash", tone: "warn" },
    ],
  };
}

/** What exactly changed, field by field. */
export async function activityDetails(id: string): Promise<RecordDetails> {
  const r = await prisma.auditLog.findUnique({ where: { id }, select: { before: true, after: true } });
  if (!r) throw notFound("We couldn't find that entry.");
  const show = (label: string, v: Prisma.JsonValue) => (v && typeof v === "object" && Object.keys(v).length ? [`${label}\n${Object.entries(v).map(([k, x]) => `${k}: ${typeof x === "string" ? x : JSON.stringify(x)}`).join("\n")}`] : []);
  const text = [...show("Before", r.before), ...show("After", r.after)].join("\n\n");
  return text ? { body: { label: "What changed", text } } : {};
}

/** For the numbers per filter. */
export const countActivity = (p: ListParams) => prisma.auditLog.count({ where: where(p) });
