import "server-only";
import type { AdminRole } from "@prisma/client";
import { allows, grantsOf, type AdminPermission, type Grants } from "@/lib/admin/access";
import { forbidden } from "@/server/http/errors";

/** A signed-in admin's grants. An admin without a role (or with an archived one) may do nothing. */
export function adminGrants(user: { role: string; adminRole?: AdminRole | null }): Grants {
  if (user.role !== "ADMIN") return new Set();
  const role = user.adminRole && !user.adminRole.archivedAt ? user.adminRole : null;
  return grantsOf(role);
}

export function assertAllowed(grants: Grants, permission: AdminPermission): void {
  if (!allows(grants, permission)) throw forbidden("Your role doesn't allow this. Ask a Super Admin for access.");
}
