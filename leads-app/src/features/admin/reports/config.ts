import type { ResourceConfig } from "@/lib/admin/resource";
import { REPORT_REASONS } from "@/lib/labels";

export const reportsConfig: ResourceConfig = {
  resource: "reports",
  title: "Reports",
  sub: "Customers say a lead was wrong",
  noun: "report",
  columns: [
    { key: "id", label: "Report ID", type: "text", fixed: true },
    { key: "lead", label: "Lead ID", type: "text" },
    { key: "buyer", label: "Buyer", type: "text", sort: "buyer", fixed: true },
    { key: "phone", label: "WhatsApp", type: "text", off: true },
    { key: "customer", label: "Reported by", type: "text", sort: "customer" },
    { key: "property", label: "Property", type: "text", off: true },
    { key: "listing", label: "Listing ID", type: "text", off: true },
    { key: "reason", label: "Reason", type: "text", sort: "reason" },
    { key: "details", label: "Details", type: "long" },
    { key: "delivered", label: "Lead delivered", type: "text", sort: "delivered" },
    { key: "decided", label: "Decided on", type: "text", sort: "decided", off: true },
    { key: "note", label: "Our note", type: "long", off: true },
    { key: "status", label: "Status", type: "pill", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "open", label: "Open" },
    { value: "upheld", label: "Accepted" },
    { value: "rejected", label: "Rejected" },
  ],
  filters: [
    { key: "reason", label: "Reason", kind: "select", options: REPORT_REASONS },
    { key: "city", label: "City", kind: "select" },
    {
      key: "customer",
      label: "Customer type",
      kind: "select",
      options: [
        { value: "OWNER", label: "Owner" },
        { value: "AGENT", label: "Agent" },
        { value: "AGENCY", label: "Agency" },
      ],
    },
    { key: "delivered", label: "Lead delivered", kind: "date", more: true },
    { key: "decided", label: "Decided", kind: "date", more: true },
  ],
  perms: { delete: "reports:approve", export: "reports:viewAll", run: "reports:approve", move: "reports:approve" },
  moveColumn: "status",
  restorable: true,
  rowAction: { label: "Decide", icon: "task" },
  emptyHint: "No reports. Customers can report a lead within a week of getting it.",
};
