import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { ordersConfig } from "@/features/admin/orders/config";
import { getOrders, getPlanOptions } from "@/features/admin/orders/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Orders" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function OrdersPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("packages:viewAll", "/admin/customers/orders");
  const params = parseListParams(await searchParams);
  const [result, plans] = await Promise.all([getOrders(params), getPlanOptions()]);
  return <ResourceTable config={{ ...ordersConfig, filter: { label: "Plan", options: plans } }} result={result} params={params} />;
}
