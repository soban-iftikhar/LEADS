import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "All leads" };

export default async function LeadsPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("leads", searchParams)} />;
}
