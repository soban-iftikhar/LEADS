import type { Metadata } from "next";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { saveScheduleAction } from "@/features/admin/schedules/actions";
import { schedulesConfig } from "@/features/admin/schedules/config";
import { getSchedules, getSourceChoices } from "@/features/admin/schedules/queries";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Schedules" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function SchedulesPage({ searchParams }: { searchParams: SP }) {
  const params = parseListParams(await searchParams);
  const [result, sources] = await Promise.all([getSchedules(params), getSourceChoices()]);
  return <ResourceTable config={schedulesConfig} result={result} params={params} options={{ portals: sources }} save={saveScheduleAction} />;
}
