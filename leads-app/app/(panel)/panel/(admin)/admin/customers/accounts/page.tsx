import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { toggleSuspensionAction } from "@/features/admin/accounts/actions";
import { accountsConfig } from "@/features/admin/accounts/config";
import { getAccountKpis, getAccounts } from "@/features/admin/accounts/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Accounts" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function AccountsPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("users:view", "/admin/customers/accounts");
  const params = parseListParams(await searchParams);
  const [result, k] = await Promise.all([getAccounts(params), getAccountKpis()]);
  return (
    <ResourceTable
      config={accountsConfig}
      result={result}
      params={params}
      rowAction={toggleSuspensionAction}
      kpis={
        <KpiRow
          items={[
            { label: "Customers", value: formatNumber(k.all) },
            { label: "Agencies", value: formatNumber(k.agencies) },
            { label: "Suspended", value: formatNumber(k.suspended) },
          ]}
        />
      }
    />
  );
}
