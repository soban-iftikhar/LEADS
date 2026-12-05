import type { Metadata } from "next";
import { headers } from "next/headers";
import { RolesScreen } from "@/features/admin/roles/RolesScreen";
import { allows } from "@/lib/admin/access";
import { listRoleViews } from "@/server/modules/admin/team";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Roles & permissions" };

export default async function RolesPage() {
  const { grants } = await requireAdmin((await headers()).get("x-leads-path") ?? "/admin/settings/roles");
  const roles = await listRoleViews();
  const can = { create: allows(grants, "team:create"), edit: allows(grants, "team:edit"), remove: allows(grants, "team:delete") };
  return <RolesScreen roles={roles} can={can} mine={grants === "all" ? "all" : [...grants]} />;
}
