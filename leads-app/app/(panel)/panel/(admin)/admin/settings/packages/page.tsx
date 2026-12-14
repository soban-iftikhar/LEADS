import type { Metadata } from "next";
import { savePackageAction } from "@/features/admin/packages/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Packages" };

export default async function PackagesPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("packages", searchParams)} save={savePackageAction} />;
}
