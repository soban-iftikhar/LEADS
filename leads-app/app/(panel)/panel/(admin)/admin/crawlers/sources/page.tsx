import type { Metadata } from "next";
import { runNowAction } from "@/features/admin/sources/actions";
import { LiveCrawl } from "@/features/admin/sources/components/LiveCrawl";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { liveCrawl } from "@/server/modules/admin/crawl-live";

export const metadata: Metadata = { title: "Sources" };

export default async function SourcesPage({ searchParams }: { searchParams: SearchParams }) {
  const list = await adminList("sources", searchParams); // checks the crawl:view permission first
  return <ResourceTable {...list} rowAction={runNowAction} intro={<LiveCrawl initial={await liveCrawl()} />} />;
}
