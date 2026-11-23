import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { ADMIN_ROLES, adminRoleLabel, type AdminRole } from "@/lib/admin/team";
import { formatRelative } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { revokeAllSessions } from "@/server/auth/session";
import { newTotpSecret } from "@/server/auth/totp";
import { prisma } from "@/server/db";
import { conflict, forbidden, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/**
 * Team (ADMIN_BUILD 6.9): people who can open the admin. Deactivate, never delete; nobody can
 * deactivate themselves. A deactivated admin can't sign in (their sessions end at once).
 */

const admins: Prisma.UserWhereInput = { role: "ADMIN", status: { not: "DELETED" } };

const where = (p: ListParams, tab = p.tab): Prisma.UserWhereInput => ({
  ...admins,
  ...(tab === "active" ? { status: "ACTIVE" } : tab === "deactivated" ? { status: "SUSPENDED" } : {}),
  ...(p.filter !== "all" ? { adminRole: p.filter.toUpperCase() } : {}),
  ...(p.q ? { OR: [{ fullName: { contains: p.q, mode: "insensitive" } }, { email: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  person: (d) => ({ fullName: d }),
  role: (d) => ({ adminRole: d }),
  last: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
};

export async function listTeam(p: ListParams, me: string, take?: number): Promise<ListResult> {
  const tabs = ["all", "active", "deactivated"];
  const [rows, total, ...counts] = await Promise.all([
    prisma.user.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { createdAt: "asc" }, { id: "asc" }), ...pageWindow(p.page, take), select: { id: true, fullName: true, email: true, adminRole: true, status: true, lastLoginAt: true } }),
    prisma.user.count({ where: where(p) }),
    ...tabs.map((t) => prisma.user.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map((r): Row => {
      const off = r.status === "SUSPENDED";
      return {
        id: r.id,
        cells: {
          person: { a: r.id === me ? `${r.fullName} (you)` : r.fullName, b: r.email },
          role: { label: adminRoleLabel(r.adminRole), tone: r.adminRole === "SUPER_ADMIN" ? "acc" : "neutral" },
          last: r.lastLoginAt ? formatRelative(r.lastLoginAt.toISOString()) : "never",
          status: off ? { label: "Deactivated", tone: "warn" } : { label: "Active", tone: "ok" },
        },
        action:
          r.id === me
            ? null
            : off
              ? { label: "Reactivate" }
              : { label: "Deactivate", confirm: { title: `Deactivate ${r.fullName}?`, text: "They can't open the admin until you reactivate them. Nothing is deleted.", label: "Deactivate" } },
        values: { name: r.fullName, email: r.email, role: r.adminRole ?? "OPERATOR" },
      };
    }),
  };
}

export type TeamInput = { id?: string; name: string; email?: string; role: AdminRole };
export type Invite = { email: string; password: string; authenticator: string };

/** Invite (new admin with a one-time password and an authenticator secret) or edit name/role. */
export async function saveTeamMember(actor: AdminActor, input: TeamInput): Promise<Invite | null> {
  if (input.id) {
    if (input.id === actor.id && input.role !== "SUPER_ADMIN") throw forbidden("You can't take super admin away from yourself.");
    await prisma.$transaction(async (tx) => {
      const before = await tx.user.findFirst({ where: { id: input.id, ...admins }, select: { fullName: true, adminRole: true } });
      if (!before) throw notFound("We couldn't find that person.");
      await tx.user.update({ where: { id: input.id }, data: { fullName: input.name, adminRole: input.role } });
      await audit(tx, { actorId: actor.id, action: "team.updated", entity: "user", entityId: input.id, before, after: { fullName: input.name, adminRole: input.role }, summary: `Made ${input.name} ${ADMIN_ROLES[input.role]}`, ip: actor.ip });
    });
    return null;
  }
  const email = (input.email ?? "").toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw conflict("Someone already uses this email.", { email: "Someone already uses this email." });
  const password = crypto.randomBytes(18).toString("base64url");
  const totp = newTotpSecret(email);
  await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { email, fullName: input.name, role: "ADMIN", adminRole: input.role, passwordHash: await bcrypt.hash(password, 12), emailVerifiedAt: new Date(), totpSecretEnc: totp.secretEnc, totpEnabledAt: new Date() },
    });
    // never the password or the secret in the log
    await audit(tx, { actorId: actor.id, action: "team.invited", entity: "user", entityId: u.id, after: { email, adminRole: input.role }, summary: `Invited ${input.name} as ${ADMIN_ROLES[input.role]}`, ip: actor.ip });
  });
  return { email, password, authenticator: totp.uri };
}

/** Deactivate active people and reactivate deactivated ones. Never yourself. */
export async function toggleTeam(actor: AdminActor, ids: string[]): Promise<{ off: number; on: number }> {
  if (ids.includes(actor.id)) throw forbidden("You can't deactivate yourself.");
  const rows = await prisma.user.findMany({ where: { id: { in: ids }, ...admins }, select: { id: true, status: true, fullName: true } });
  let off = 0;
  let on = 0;
  for (const u of rows) {
    const deactivate = u.status === "ACTIVE";
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: deactivate ? { status: "SUSPENDED", deactivatedAt: new Date() } : { status: "ACTIVE", deactivatedAt: null } });
      await audit(tx, { actorId: actor.id, action: deactivate ? "team.deactivated" : "team.reactivated", entity: "user", entityId: u.id, summary: `${deactivate ? "Deactivated" : "Reactivated"} ${u.fullName}`, ip: actor.ip });
    });
    if (deactivate) {
      await revokeAllSessions(u.id, "admin");
      off++;
    } else on++;
  }
  return { off, on };
}

export async function adminRoleOf(id: string) {
  return (await prisma.user.findUnique({ where: { id }, select: { adminRole: true } }))?.adminRole ?? null;
}
