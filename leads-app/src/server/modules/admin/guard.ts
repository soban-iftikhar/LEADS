import "server-only";
import { headers } from "next/headers";
import type { Grants, Permission } from "@/lib/access/modules";
import { requirePermission } from "@/server/access";
import { clientIp } from "@/server/http/client-ip";
import { forbidden } from "@/server/http/errors";

export type AdminActor = { id: string; name: string; ip?: string; /** What they may do themselves (users: nobody grants more than they hold). */ grants: Grants };

/**
 * The check inside every staff server action (DR-47): signed in, staff, second step done, and
 * holding `permission`. The page already checked, but an action is its own HTTP endpoint.
 */
export async function requireAdminActor(permission: Permission): Promise<AdminActor> {
  const actor = await requirePermission(permission);
  if (actor.kind !== "STAFF") throw forbidden();
  return { id: actor.id, name: actor.name, ip: clientIp({ headers: await headers() }), grants: actor.grants };
}
