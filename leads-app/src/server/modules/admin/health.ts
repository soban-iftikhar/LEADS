import "server-only";
import { Prisma } from "@prisma/client";
import { scalePosition, verdict, VITALS, type VitalName } from "@/lib/admin/vitals";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/** Site health (ADMIN_BUILD 6.9): p75 web vitals from real visitors and grouped browser errors. */

const WINDOW_DAYS = 7;

export async function vitalsSummary(device: "mobile" | "desktop") {
  const rows = await prisma.$queryRaw<{ name: VitalName; p75: number | null; n: number }[]>(Prisma.sql`
    SELECT name, percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::float8 AS p75, count(*)::int AS n
    FROM ops.web_vitals
    WHERE device = ${device} AND name IN ('LCP', 'INP', 'CLS') AND created_at > now() - make_interval(days => ${WINDOW_DAYS})
    GROUP BY name`);
  return (Object.keys(VITALS) as VitalName[]).map((name) => {
    const r = rows.find((x) => x.name === name);
    const p75 = r?.p75 ?? null;
    return {
      name,
      label: VITALS[name].label,
      unit: VITALS[name].unit,
      value: p75 === null ? null : VITALS[name].scale(p75),
      samples: r?.n ?? 0,
      verdict: p75 === null ? null : verdict(name, p75),
      position: p75 === null ? null : scalePosition(name, p75),
    };
  });
}

export async function errorGroups() {
  const rows = await prisma.clientError.findMany({ orderBy: [{ status: "asc" }, { lastSeenAt: "desc" }], take: 50 });
  return rows.map((e) => ({ id: e.id, message: e.message, where: e.where, stack: e.stack, count: e.count, status: e.status as "OPEN" | "FIXED", lastSeenAt: e.lastSeenAt.toISOString() }));
}

/** Mark fixed: it stays listed, and comes back as open if it happens again. */
export async function markErrorFixed(actor: AdminActor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const e = await tx.clientError.findUnique({ where: { id }, select: { message: true, status: true } });
    if (!e) throw notFound("We couldn't find that error.");
    if (e.status === "FIXED") throw conflict("Already marked fixed.");
    await tx.clientError.update({ where: { id }, data: { status: "FIXED" } });
    await audit(tx, { actorId: actor.id, action: "error.fixed", entity: "clientError", entityId: id, summary: `Marked fixed: ${e.message.slice(0, 80)}`, ip: actor.ip });
  });
}
