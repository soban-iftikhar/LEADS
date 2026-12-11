import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { KpiRow } from "@/components/ui/Kpi";
import { toggleCampaignsAction } from "@/features/admin/campaigns/actions";
import { campaignsConfig } from "@/features/admin/campaigns/config";
import { getCampaignKpis, getCampaigns } from "@/features/admin/campaigns/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Campaigns" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function CampaignsPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("campaigns:view", "/admin/outreach/campaigns");
  const params = parseListParams(await searchParams);
  const [result, k] = await Promise.all([getCampaigns(params), getCampaignKpis()]);
  return (
    <ResourceTable
      config={campaignsConfig}
      result={result}
      params={params}
      rowAction={toggleCampaignsAction}
      kpis={
        <KpiRow
          items={[
            { label: "Running", value: formatNumber(k.running) },
            { label: "Messages sent", value: formatNumber(k.sent) },
            { label: "Leads", value: formatNumber(k.leads) },
          ]}
        />
      }
    />
  );
}
