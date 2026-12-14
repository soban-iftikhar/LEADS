import type { Metadata } from "next";
import { inviteProperties } from "@/features/admin/selection/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Selection" };

export default async function SelectionPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("selection", searchParams)} rowAction={inviteProperties} />;
}
