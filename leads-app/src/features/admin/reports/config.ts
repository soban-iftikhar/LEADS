import type { ResourceConfig } from "@/lib/admin/resource";
import { REPORT_REASONS } from "@/lib/labels";

export const reportsConfig: ResourceConfig = {
  resource: "reports",
  title: "Reports",
  sub: "Customers say a lead was wrong",
  noun: "report",
  columns: [
    { key: "buyer", label: "Buyer", type: "title", sort: "buyer" },
    { key: "reason", label: "Reason", type: "text" },
    { key: "age", label: "Age", type: "text", sort: "age" },
    { key: "status", label: "Status", type: "pill", sort: "status" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "open", label: "Open" },
    { value: "upheld", label: "Upheld" },
    { value: "rejected", label: "Rejected" },
  ],
  filter: { label: "Reason", options: REPORT_REASONS.map((r) => ({ value: r.value.toLowerCase(), label: r.label })) },
  canArchive: true,
  rowAction: { bulk: true },
  emptyHint: "No reports. Customers can report a lead within a week of getting it.",
};
