import "server-only";
import type { Prisma } from "@prisma/client";
import { describeAction, entitiesOf, SECTION_OF } from "@/lib/admin/activity";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { formatStamp } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";

/** Activity log (ADMIN_BUILD 6.9): everything that changed, read only. */

const where = (p: ListParams): Prisma.AuditLogWhereInput => ({
  ...(p.filter !== "all" ? { entity: { in: entitiesOf(p.filter) } } : {}),
  ...(p.q ? { OR: [{ summary: { contains: p.q, mode: "insensitive" } }, { action: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.AuditLogOrderByWithRelationInput> = {
  when: (d) => ({ createdAt: d }),
};

export async function listActivity(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "desc" }), ...pageWindow(p.page, take) }),
    prisma.auditLog.count({ where: where(p) }),
  ]);
  // audit rows keep only the actor's id; names are looked up for this page
  const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])))] } }, select: { id: true, fullName: true, role: true } });
  return {
    total,
    counts: {},
    rows: rows.map((r): Row => {
      const a = actors.find((x) => x.id === r.actorUserId);
      return {
        id: r.id,
        cells: {
          when: formatStamp(r.createdAt.toISOString()),
          who: { a: a ? a.fullName : "System", b: SECTION_OF[r.entity] ?? r.entity },
          what: r.summary ?? describeAction(r.action),
        },
      };
    }),
  };
}
