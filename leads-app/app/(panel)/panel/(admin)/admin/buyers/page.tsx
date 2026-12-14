import type { Metadata } from "next";
import { toggleBuyersAction } from "@/features/admin/buyers/actions";
import { buyersConfig, forBuyers } from "@/features/admin/buyers/config";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { listBuyers } from "@/server/modules/admin/buyers";
import { parseListParams } from "@/lib/admin/resource";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Buyers" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function BuyersPage({ searchParams }: { searchParams: SP }) {
  const actor = await requireStaffPage("buyers:view", "/admin/buyers");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={forBuyers(buyersConfig, actor.grants)} result={await listBuyers(params, actor)} params={params} rowAction={toggleBuyersAction} />;
}
