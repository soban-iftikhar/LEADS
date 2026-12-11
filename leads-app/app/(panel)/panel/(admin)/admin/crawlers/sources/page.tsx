import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { runNowAction, saveSourceAction } from "@/features/admin/sources/actions";
import { sourcesConfig } from "@/features/admin/sources/config";
import { getSourceKpis, getSources } from "@/features/admin/sources/queries";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Sources" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function SourcesPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("crawl:view", "/admin/crawlers/sources");
  const params = parseListParams(await searchParams);
  const [result, k] = await Promise.all([getSources(params), getSourceKpis()]);
  return (
    <ResourceTable
      config={sourcesConfig}
      result={result}
      params={params}
      rowAction={runNowAction}
      save={saveSourceAction}
      kpis={
        <KpiRow
          items={[
            { label: "Records today", value: formatNumber(k.today) },
            { label: "Running", value: formatNumber(k.running) },
            { label: "Blocked", value: formatNumber(k.blocked) },
          ]}
        />
      }
    />
  );
}
