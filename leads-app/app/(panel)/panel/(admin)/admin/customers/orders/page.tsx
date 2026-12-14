import type { Metadata } from "next";
import { saveOrderAction } from "@/features/admin/orders/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("orders", searchParams)} save={saveOrderAction} />;
}
