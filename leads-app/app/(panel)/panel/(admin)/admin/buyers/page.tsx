import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Buyers" };

export default async function BuyersPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("buyers", searchParams)} />;
}
