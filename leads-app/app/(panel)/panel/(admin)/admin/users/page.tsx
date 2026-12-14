import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { usersConfigFor } from "@/features/admin/users/config";
import { getUserKpis, getUsers } from "@/features/admin/users/queries";
import { UsersScreen } from "@/features/admin/users/UsersScreen";
import { can } from "@/lib/access/modules";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Users" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function UsersPage({ searchParams }: { searchParams: SP }) {
  const actor = await requireStaffPage("users:view", "/admin/users");
  const params = parseListParams(await searchParams);
  const [result, k] = await Promise.all([getUsers(params, actor), getUserKpis()]);
  return (
    <UsersScreen
      config={usersConfigFor(actor.grants)}
      result={result}
      params={params}
      mayApprove={can(actor.grants, "users", "approve")}
      mayManagePermissions={can(actor.grants, "users", "managePermissions")}
      kpis={
        <KpiRow
          four
          items={[
            { label: "Users", value: formatNumber(k.all), icon: "people", href: "/admin/users" },
            { label: "Waiting for approval", value: formatNumber(k.waiting), icon: "clock", href: "/admin/users?tab=waiting" },
            { label: "Staff", value: formatNumber(k.staff), icon: "shield", href: "/admin/users?filter=staff" },
            { label: "Disabled", value: formatNumber(k.disabled), icon: "lock", href: "/admin/users?tab=disabled" },
          ]}
        />
      }
    />
  );
}
