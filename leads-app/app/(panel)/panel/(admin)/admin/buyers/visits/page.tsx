import type { Metadata } from "next";
import { saveVisitAction } from "@/features/admin/buyers/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Visits" };

export default async function BuyerVisitsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("visits", searchParams)} save={saveVisitAction} />;
}
