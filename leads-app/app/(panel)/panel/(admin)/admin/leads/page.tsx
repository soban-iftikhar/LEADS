import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { leadsConfig } from "@/features/admin/leads/config";
import { getLeadKpis, getLeads } from "@/features/admin/leads/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "All leads" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function LeadsPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("leads:viewAll", "/admin/leads");
  const params = parseListParams(await searchParams);
  const [result, k] = await Promise.all([getLeads(params), getLeadKpis()]);
  return (
    <ResourceTable
      config={leadsConfig}
      result={result}
      params={params}
      kpis={
        <KpiRow
          items={[
            { label: "This month", value: formatNumber(k.thisMonth) },
            { label: "New", value: formatNumber(k.fresh) },
            { label: "Won", value: formatNumber(k.won) },
          ]}
        />
      }
    />
  );
}
