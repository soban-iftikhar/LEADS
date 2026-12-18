import type { Metadata } from "next";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { runScheduleNowAction } from "@/features/admin/schedules/actions";

export const metadata: Metadata = { title: "Schedules" };

export default async function SchedulesPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("schedules", searchParams)} rowAction={runScheduleNowAction} />;
}
