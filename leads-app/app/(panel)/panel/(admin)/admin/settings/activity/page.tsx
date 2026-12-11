import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { activityConfig } from "@/features/admin/activity/config";
import { getActivity } from "@/features/admin/activity/queries";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { parseListParams } from "@/lib/admin/resource";

export const metadata: Metadata = { title: "Activity log" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ActivityPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("audit:view", "/admin/settings/activity");
  const params = parseListParams(await searchParams);
  return <ResourceTable config={activityConfig} result={await getActivity(params)} params={params} />;
}
