import type { Metadata } from "next";
import { headers } from "next/headers";
import { savePageAction } from "@/features/admin/website/actions";
import { pagesConfig } from "@/features/admin/website/pages-config";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { configFor } from "@/lib/admin/access";
import { parseListParams } from "@/lib/admin/resource";
import { listPages } from "@/server/modules/site/service";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Pages" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function PagesScreen({ searchParams }: { searchParams: SP }) {
  const { grants } = await requireAdmin((await headers()).get("x-leads-path") ?? "/admin/website/pages");
  const params = parseListParams(await searchParams);
  const result = await listPages(params);
  return <ResourceTable config={configFor(pagesConfig, grants, "website")} result={result} params={params} save={savePageAction} />;
}
