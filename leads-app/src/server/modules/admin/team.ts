import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import type { NewMemberSecrets } from "@/features/admin/team/schema";
import { allows, normalizeGrants, type AdminPermission } from "@/lib/admin/access";
import { pageWindow, type ListParams, type ListResult, type Option, type Row } from "@/lib/admin/resource";
import { orderFor } from "@/lib/sort";
import { newTotpSecret } from "@/server/auth/totp";
import { prisma } from "@/server/db";
import { conflict, forbidden, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/**
 * Admin team and roles (Settings > Team, Settings > Roles & permissions).
 *
 * Escalation rules, enforced here and not only in the UI:
 *  - only a Super Admin can give or take the Super Admin role;
 *  - a role can only be given grants the person saving it has themselves;
 *  - nobody changes their own role or switches themselves off;
 *  - the last active Super Admin can't be demoted or switched off.
 * New members get a one-time password and an authenticator secret, shown once (as the CLI does).
 */

const isSuper = (actor: AdminActor) => actor.grants === "all";

// ---------------------------------------------------------------- roles

export async function roleOptions(): Promise<Option[]> {
  const rows = await prisma.adminRole.findMany({ where: { archivedAt: null }, orderBy: [{ system: "desc" }, { name: "asc" }], select: { id: true, name: true } });
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

export type RoleView = { id: string; name: string; description: string; system: boolean; permissions: string[]; members: number };

export async function listRoleViews(): Promise<RoleView[]> {
  const rows = await prisma.adminRole.findMany({
    where: { archivedAt: null },
    orderBy: [{ system: "desc" }, { name: "asc" }],
    include: { _count: { select: { members: { where: { role: "ADMIN", deactivatedAt: null } } } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description ?? "", system: r.system, permissions: r.permissions, members: r._count.members }));
}

export type RoleInput = { id?: string; name: string; description: string; permissions: string[] };

export async function saveRole(actor: AdminActor, input: RoleInput): Promise<{ id: string; created: boolean }> {
  const grants = normalizeGrants(input.permissions);
  const beyond = grants.filter((g) => !allows(actor.grants, g));
  if (beyond.length) throw forbidden(`You can only give rights you have yourself (${beyond.slice(0, 3).join(", ")}${beyond.length > 3 ? "…" : ""}).`);
  const clash = await prisma.adminRole.findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) throw conflict("A role with this name already exists.", { name: "A role with this name already exists." });
  const data = { name: input.name, description: input.description || null, permissions: grants };
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.adminRole.findUnique({ where: { id: input.id } });
      if (!before || before.archivedAt) throw notFound("We couldn't find that role.");
      if (before.system) throw forbidden("Super Admin always has every right and can't be changed.");
      await tx.adminRole.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "role.updated", entity: "admin_role", entityId: input.id, before: { name: before.name, permissions: before.permissions }, after: data, summary: `Edited role ${input.name}`, ip: actor.ip });
      return { id: input.id, created: false };
    }
    const row = await tx.adminRole.create({ data });
    await audit(tx, { actorId: actor.id, action: "role.created", entity: "admin_role", entityId: row.id, after: data, summary: `Added role ${input.name}`, ip: actor.ip });
    return { id: row.id, created: true };
  });
}

/** Archived, not deleted (the audit log names it). Only a role nobody has. */
export async function archiveRole(actor: AdminActor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const role = await tx.adminRole.findUnique({ where: { id }, include: { _count: { select: { members: { where: { deactivatedAt: null } } } } } });
    if (!role || role.archivedAt) throw notFound("We couldn't find that role.");
    if (role.system) throw forbidden("Super Admin can't be removed.");
    if (role._count.members > 0) throw conflict(`${role._count.members} member(s) still have this role. Give them another role first.`);
    await tx.adminRole.update({ where: { id }, data: { archivedAt: new Date(), name: `${role.name} (removed ${Date.now()})` } });
    await audit(tx, { actorId: actor.id, action: "role.archived", entity: "admin_role", entityId: id, before: { name: role.name }, summary: `Removed role ${role.name}`, ip: actor.ip });
  });
}

// ---------------------------------------------------------------- members

const memberWhere = (p: ListParams): Prisma.UserWhereInput => ({
  role: "ADMIN",
  deletedAt: null,
  ...(p.tab === "active" ? { deactivatedAt: null } : p.tab === "off" ? { deactivatedAt: { not: null } } : {}),
  ...(p.filter !== "all" ? { adminRoleId: p.filter } : {}),
  ...(p.q ? { OR: [{ fullName: { contains: p.q, mode: "insensitive" } }, { email: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const MEMBER_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.UserOrderByWithRelationInput> = {
  member: (d) => ({ fullName: d }),
  lastLogin: (d) => ({ lastLoginAt: { sort: d, nulls: "last" } }),
};

export async function listTeam(p: ListParams, take?: number): Promise<ListResult> {
  // the filter is a role id; anything else (an old link) means all
  const params = /^[0-9a-f-]{36}$/i.test(p.filter) ? p : { ...p, filter: "all" };
  const where = memberWhere(params);
  const [rows, total, all, active, off] = await Promise.all([
    prisma.user.findMany({ where, orderBy: orderFor(params.sort, MEMBER_SORTS, { fullName: "asc" }, { id: "asc" }), ...pageWindow(params.page, take), include: { adminRole: true } }),
    prisma.user.count({ where }),
    prisma.user.count({ where: memberWhere({ ...params, tab: "all" }) }),
    prisma.user.count({ where: memberWhere({ ...params, tab: "active" }) }),
    prisma.user.count({ where: memberWhere({ ...params, tab: "off" }) }),
  ]);
  return {
    total,
    counts: { all, active, off },
    rows: rows.map((u): Row => ({
      id: u.id,
      cells: {
        member: { a: u.fullName, b: u.email },
        role: u.adminRole && !u.adminRole.archivedAt ? { label: u.adminRole.name, tone: u.adminRole.system ? "acc" : "info" } : { label: "No role", tone: "warn" },
        twofa: u.totpEnabledAt ? "On" : "Off",
        lastLogin: u.lastLoginAt ? u.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : "Never",
        status: u.deactivatedAt ? { label: "Off", tone: "neutral" } : { label: "Active", tone: "ok" },
      },
      values: { name: u.fullName, email: u.email, roleId: u.adminRoleId ?? "", status: u.deactivatedAt ? "off" : "active" },
    })),
  };
}

export type { NewMemberSecrets };
export type MemberInput = { id?: string; name: string; email: string; roleId: string; status: "active" | "off" };

async function assertRoleAssignable(tx: Prisma.TransactionClient, actor: AdminActor, roleId: string) {
  const role = await tx.adminRole.findUnique({ where: { id: roleId } });
  if (!role || role.archivedAt) throw notFound("That role no longer exists.");
  if (role.system && !isSuper(actor)) throw forbidden("Only a Super Admin can make someone a Super Admin.");
  const beyond = role.permissions.filter((g) => !allows(actor.grants, g as AdminPermission));
  if (!role.system && beyond.length) throw forbidden("That role has rights you don't have, so you can't give it.");
  return role;
}

async function activeSuperAdmins(tx: Prisma.TransactionClient): Promise<number> {
  return tx.user.count({ where: { role: "ADMIN", deactivatedAt: null, deletedAt: null, adminRole: { system: true, archivedAt: null } } });
}

export async function saveMember(actor: AdminActor, input: MemberInput): Promise<{ created: boolean; secrets?: NewMemberSecrets }> {
  const email = input.email.trim().toLowerCase();
  return prisma.$transaction(async (tx) => {
    await assertRoleAssignable(tx, actor, input.roleId);
    if (!input.id) {
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) throw conflict("This email already has an account.", { email: "This email already has an account." });
      const password = crypto.randomBytes(18).toString("base64url");
      const totp = newTotpSecret(email);
      const row = await tx.user.create({
        data: { email, fullName: input.name, role: "ADMIN", adminRoleId: input.roleId, passwordHash: await bcrypt.hash(password, 12), emailVerifiedAt: new Date(), totpSecretEnc: totp.secretEnc, totpEnabledAt: new Date(), deactivatedAt: input.status === "off" ? new Date() : null },
      });
      await audit(tx, { actorId: actor.id, action: "admin.created", entity: "user", entityId: row.id, after: { email, roleId: input.roleId }, summary: `Added team member ${email}`, ip: actor.ip });
      return { created: true, secrets: { email, password, totpUri: totp.uri } };
    }

    const before = await tx.user.findUnique({ where: { id: input.id }, include: { adminRole: true } });
    if (!before || before.role !== "ADMIN") throw notFound("We couldn't find that team member.");
    const roleChanged = before.adminRoleId !== input.roleId;
    const switchingOff = input.status === "off" && !before.deactivatedAt;
    if (input.id === actor.id && (roleChanged || switchingOff)) throw forbidden("You can't change your own role or switch yourself off. Ask another Super Admin.");
    if (before.adminRole?.system && !isSuper(actor) && (roleChanged || switchingOff)) throw forbidden("Only a Super Admin can change a Super Admin.");
    if (before.adminRole?.system && (roleChanged || switchingOff) && (await activeSuperAdmins(tx)) <= 1) throw conflict("This is the last active Super Admin. Make someone else Super Admin first.");

    await tx.user.update({
      where: { id: input.id },
      data: { fullName: input.name, adminRoleId: input.roleId, deactivatedAt: input.status === "off" ? (before.deactivatedAt ?? new Date()) : null },
    });
    // a new role applies on their next request (rights are read per request); switching off also ends their sessions
    if (switchingOff) await tx.session.updateMany({ where: { userId: input.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, {
      actorId: actor.id, action: switchingOff ? "admin.deactivated" : "admin.updated", entity: "user", entityId: input.id,
      before: { roleId: before.adminRoleId, active: !before.deactivatedAt }, after: { roleId: input.roleId, active: input.status === "active" },
      summary: `${switchingOff ? "Switched off" : "Edited"} team member ${before.email}`, ip: actor.ip,
    });
    return { created: false };
  });
}
