import type { Metadata } from "next";
import { saveTemplateAction } from "@/features/admin/templates/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("templates", searchParams)} save={saveTemplateAction} />;
}
