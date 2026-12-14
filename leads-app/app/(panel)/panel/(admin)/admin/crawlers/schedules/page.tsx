import type { Metadata } from "next";
import { saveScheduleAction } from "@/features/admin/schedules/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Schedules" };

export default async function SchedulesPage({ searchParams }: { searchParams: SearchParams }) {
  return <ResourceTable {...await adminList("schedules", searchParams)} save={saveScheduleAction} />;
}
