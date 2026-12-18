import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Visits" };

export default async function BuyerVisitsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("visits", searchParams)} />;
}
