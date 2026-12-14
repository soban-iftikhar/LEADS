import type { Metadata } from "next";
import { forBuyers, visitsConfig } from "@/features/admin/buyers/config";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { listBuyerVisits } from "@/server/modules/admin/buyers";
import { parseListParams } from "@/lib/admin/resource";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Visits" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function BuyerVisitsPage({ searchParams }: { searchParams: SP }) {
  const actor = await requireStaffPage("buyers:view", "/admin/buyers/visits");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={forBuyers(visitsConfig, actor.grants)} result={await listBuyerVisits(params)} params={params} />;
}
