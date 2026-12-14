import type { Metadata } from "next";
import { runNowAction, saveSourceAction } from "@/features/admin/sources/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Sources" };

export default async function SourcesPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("sources", searchParams)} save={saveSourceAction} rowAction={runNowAction} />;
}
