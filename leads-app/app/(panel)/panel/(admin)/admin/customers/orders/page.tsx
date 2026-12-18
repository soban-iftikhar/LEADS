import type { Metadata } from "next";
import { OrdersScreen } from "@/features/admin/orders/OrdersScreen";
import { adminList, type SearchParams } from "@/features/admin/registry";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  return <OrdersScreen {...await adminList("orders", searchParams)} />;
}
