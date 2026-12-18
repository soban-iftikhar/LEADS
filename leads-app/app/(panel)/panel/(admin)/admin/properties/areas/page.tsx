import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Areas" };

export default async function AreasPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("areas", searchParams)} />;
}
