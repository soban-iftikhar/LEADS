import "server-only";
import { headers } from "next/headers";
import type { Grants, Permission } from "@/lib/access/modules";
import { mayInConsole, requirePermission } from "@/server/access";
import { clientIp } from "@/server/http/client-ip";
import { forbidden } from "@/server/http/errors";

export type AdminActor = { id: string; name: string; ip?: string; /** What they may do themselves (users: nobody grants more than they hold). */ grants: Grants };

/**
 * The check inside every admin server action (DR-47, DR-53): signed in, second step done, and
 * holding `permission` for every customer's rows. The page already checked, but an action is its own HTTP endpoint.
 */
export async function requireAdminActor(permission: Permission): Promise<AdminActor> {
  const actor = await requirePermission(permission);
  if (!mayInConsole(actor, permission)) throw forbidden();
  return { id: actor.id, name: actor.name, ip: clientIp({ headers: await headers() }), grants: actor.grants };
}
