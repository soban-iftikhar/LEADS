import "server-only";
import { STAFF_TWO_FACTOR } from "@/server/auth/two-factor";
import type { Prisma, User } from "@prisma/client";
import { redirect } from "next/navigation";
import { ALL_GRANTS, can, canInConsole, defaultGrants, needsPhoneFor, normalizeGrants, parsePermission, permissionRows, scopeOf, type Grants, type Module, type PanelKind, type Permission } from "@/lib/access/modules";
import { currentAuth } from "@/server/auth/current";
import type { Auth } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { AppError, forbidden, unauthenticated } from "@/server/http/errors";
import { redis } from "@/server/redis";

/**
 * Panel access on the server (DR-47). The server is the gate: every route handler, server action
 * and page loader asks for a permission here. A hidden button is not security.
 *
 * Grants are cached in Redis under the user's `perm_version`. Saving someone's permissions bumps
 * that number, and every request already re-reads the user row with the session, so a change
 * applies on the very next request without anyone logging out.
 */

type AccessUser = Pick<User, "id" | "kind" | "status" | "isSuperAdmin" | "permVersion" | "phoneVerifiedAt">;

/** Customers who are waiting for approval (DR-48) can only reach their profile. */
const LIMITED: Grants = { notifications: ["view"], profile: ["view", "update"] };
const CACHE_TTL_SEC = 3600;

export async function grantsFor(user: AccessUser): Promise<Grants> {
  if (user.kind === "BUYER") return {};
  if (user.isSuperAdmin && user.status === "ACTIVE") return ALL_GRANTS;
  if (user.status === "PENDING_APPROVAL") return LIMITED;
  if (user.status !== "ACTIVE") return {};

  const key = `perm:${user.id}:${user.permVersion}`;
  const hit = await redis()
    .get(key)
    .catch(() => null);
  if (hit) return JSON.parse(hit) as Grants;

  const rows = await prisma.userPermission.findMany({ where: { userId: user.id }, select: { module: true, actions: true } });
  const grants = normalizeGrants(Object.fromEntries(rows.map((r) => [r.module, r.actions])));
  await redis()
    .set(key, JSON.stringify(grants), "EX", CACHE_TTL_SEC)
    .catch(() => {});
  return grants;
}

/** A signed-in panel user and what they may do. */
export type Actor = {
  id: string;
  name: string;
  kind: PanelKind;
  isSuperAdmin: boolean;
  grants: Grants;
  auth: Auth;
};

export async function actorOf(auth: Auth): Promise<Actor> {
  const u = auth.user;
  return { id: u.id, name: u.fullName.trim() || u.email, kind: u.kind as PanelKind, isSuperAdmin: u.isSuperAdmin, grants: await grantsFor(u), auth };
}

/** With STAFF_TWO_FACTOR on, staff sessions are usable only after the authenticator step (DR-38, DR-49). */
export const needsSecondStep = (auth: Auth): boolean => STAFF_TWO_FACTOR && auth.user.kind === "STAFF" && !auth.session.twoFactorPassed;

/** The 403 for a customer who must verify their WhatsApp number before doing this (DR-56). */
export const phoneFirst = () => new AppError(403, "Verify your WhatsApp number first.", { requiresPhoneVerification: "true" });

/** Throws 403 unless `actor` holds `permission` (and, for changes, has a verified WhatsApp number). */
export function assertCan(actor: Actor, permission: Permission): void {
  const [m, a] = parsePermission(permission);
  if (!can(actor.grants, m, a)) throw forbidden();
  if (needsPhoneFor(actor.kind, !!actor.auth.user.phoneVerifiedAt, permission)) throw phoneFirst();
}

/**
 * For server actions and loaders: the signed-in actor holding `permission`, else 401/403.
 * Server actions are their own HTTP endpoints, so each one calls this even if the page did.
 */
export async function requirePermission(permission: Permission): Promise<Actor> {
  const auth = await currentAuth();
  if (!auth || auth.user.kind === "BUYER") throw unauthenticated("Your session ended. Sign in again.");
  if (needsSecondStep(auth)) throw new AppError(401, "Finish two-step sign-in first.");
  const actor = await actorOf(auth);
  assertCan(actor, permission);
  return actor;
}

/**
 * For panel pages: signed out → /login?next=<path>; module not allowed → / (the panel home,
 * which shows "No access yet" when nothing is). Rows outside the user's scope are 404 in the
 * services, never 403, so their existence doesn't leak.
 */
export async function requirePagePermission(permission: Permission, path: string): Promise<Actor> {
  const auth = await currentAuth();
  if (!auth || auth.user.kind === "BUYER") redirect(`/login?next=${encodeURIComponent(path)}`);
  if (needsSecondStep(auth)) redirect(`/admin/login?next=${encodeURIComponent(path)}`);
  const actor = await actorOf(auth);
  const [m, a] = parsePermission(permission);
  if (!can(actor.grants, m, a)) redirect("/");
  if (needsPhoneFor(actor.kind, !!auth.user.phoneVerifiedAt, permission)) redirect(`/verify-phone?next=${encodeURIComponent(path)}`);
  return actor;
}

/** Prisma column that names a row's owning customer, per ownable model. */
type OwnerColumn = "customerId" | "userId";

/**
 * The owner filter for a query on an ownable module: `{}` for users with `viewAll`, else
 * `{ [column]: actor.id }`. Use it in every `where`, and treat a row it excludes as not found.
 *
 *   prisma.lead.findFirst({ where: { id, ...ownerScope(actor, "leads", "customerId") } })
 */
export function ownerScope<C extends OwnerColumn>(actor: Pick<Actor, "id" | "grants">, module: Module, column: C): Record<C, string> | Record<string, never> {
  return scopeOf(actor.grants, module) === "all" ? {} : ({ [column]: actor.id } as Record<C, string>);
}

/** Bumps a user's permission version: cached grants and open tabs pick up the change at once. */
export function bumpPermVersion(tx: Prisma.TransactionClient, userId: string) {
  return tx.user.update({ where: { id: userId }, data: { permVersion: { increment: 1 } } });
}

/** What a new panel account starts with: its kind's default grants and, for agents and agencies,
 * a pending status until an admin checks their details (DR-48). */
export function newAccountAccess(kind: PanelKind): { kind: PanelKind; status: "ACTIVE" | "PENDING_APPROVAL"; permissions: { create: { module: string; actions: string[] }[] } } {
  return { kind, status: kind === "AGENT" || kind === "AGENCY" ? "PENDING_APPROVAL" : "ACTIVE", permissions: { create: permissionRows(defaultGrants(kind)) } };
}

/** Admin screens and actions: staff, or a customer an admin gave the module to (DR-53). */
export const mayInConsole = (actor: Actor, permission: Permission): boolean => (actor.kind === "STAFF" || !!actor.auth.user.emailVerifiedAt) && canInConsole(actor.kind, actor.grants, permission);

/**
 * Admin console pages: like requirePagePermission, on every customer's rows (canInConsole).
 * Call it first in every page under /admin; layouts don't re-run on client navigation.
 */
export async function requireStaffPage(permission: Permission, path: string): Promise<Actor> {
  const actor = await requirePagePermission(permission, path);
  if (!mayInConsole(actor, permission)) redirect("/");
  return actor;
}
