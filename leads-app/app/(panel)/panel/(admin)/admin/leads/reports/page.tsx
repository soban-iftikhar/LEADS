import type { Metadata } from "next";
import { upholdReportsAction } from "@/features/admin/reports/actions";
import { reportsConfig } from "@/features/admin/reports/config";
import { getReports } from "@/features/admin/reports/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Reports" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const params = parseListParams(await searchParams);
  return <ResourceTable config={reportsConfig} result={await getReports(params)} params={params} rowAction={upholdReportsAction} />;
}
