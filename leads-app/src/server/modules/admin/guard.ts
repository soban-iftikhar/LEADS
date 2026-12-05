import "server-only";
import { headers } from "next/headers";
import type { AdminPermission, Grants } from "@/lib/admin/access";
import { currentAuth } from "@/server/auth/current";
import { clientIp } from "@/server/http/client-ip";
import { forbidden, unauthenticated } from "@/server/http/errors";
import { adminGrants, assertAllowed } from "./access";

export type AdminActor = { id: string; name: string; ip?: string; grants: Grants };

/**
 * The role check inside every admin server action. The layout already checked it, but an
 * action is its own HTTP endpoint and can be called without the page. With a permission, the
 * member's admin role must grant it too.
 */
export async function requireAdminActor(permission?: AdminPermission): Promise<AdminActor> {
  const auth = await currentAuth();
  if (!auth) throw unauthenticated("Your session ended. Sign in again.");
  if (auth.user.role !== "ADMIN" || !auth.session.twoFactorPassed || auth.user.deactivatedAt) throw forbidden();
  const grants = adminGrants(auth.user);
  if (permission) assertAllowed(grants, permission);
  return { id: auth.user.id, name: auth.user.fullName, ip: clientIp({ headers: await headers() }), grants };
}
