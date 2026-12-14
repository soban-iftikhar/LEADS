import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { UsersScreen } from "@/features/admin/users/UsersScreen";
import { can } from "@/lib/access/modules";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  const { grants, ...list } = await adminList("users", searchParams);
  return <UsersScreen {...list} mayManagePermissions={can(grants, "users", "managePermissions")} />;
}
