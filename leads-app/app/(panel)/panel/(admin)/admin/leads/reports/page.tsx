import type { Metadata } from "next";
import { acceptReportAction, rejectReportAction } from "@/features/admin/reports/actions";
import { adminList, type SearchParams } from "@/features/admin/registry";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <ResourceTable
      {...await adminList("reports", searchParams)}
      review={{
        title: "Decide report",
        decisions: [
          { label: "Reject report", ask: "Why is the lead genuine? Only our team sees this.", run: rejectReportAction },
          { label: "Accept report", run: acceptReportAction },
        ],
      }}
    />
  );
}
