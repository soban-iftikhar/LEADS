import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { saveTemplateAction } from "@/features/admin/templates/actions";
import { templatesConfig } from "@/features/admin/templates/config";
import { getTemplates } from "@/features/admin/templates/queries";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Templates" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function TemplatesPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("campaigns:view", "/admin/outreach/templates");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={templatesConfig} result={await getTemplates(params)} params={params} save={saveTemplateAction} />;
}
