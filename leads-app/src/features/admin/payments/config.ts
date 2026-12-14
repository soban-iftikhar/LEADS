import type { ResourceConfig } from "@/lib/admin/resource";

export const paymentsConfig: ResourceConfig = {
  resource: "payments",
  title: "Payments",
  sub: "Money in",
  noun: "payment",
  columns: [
    { key: "id", label: "Payment ID", type: "text", fixed: true },
    { key: "order", label: "Order ID", type: "text" },
    { key: "customer", label: "Customer", type: "text", sort: "customer", fixed: true },
    { key: "plan", label: "Package", type: "text", sort: "plan" },
    { key: "property", label: "Property", type: "text", off: true },
    { key: "amount", label: "Amount", type: "money", sort: "amount", fixed: true },
    { key: "method", label: "Method", type: "text", sort: "method" },
    { key: "reference", label: "Reference", type: "text" },
    { key: "date", label: "Date", type: "text", sort: "date" },
    { key: "status", label: "Status", type: "pill", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "paid", label: "Paid" },
    { value: "pending", label: "Pending" },
    { value: "failed", label: "Failed" },
    { value: "refunded", label: "Refunded" },
  ],
  filters: [
    { key: "method", label: "Method", kind: "select" },
    { key: "plan", label: "Package", kind: "select" },
    { key: "amount", label: "Amount (PKR)", kind: "range", more: true },
    { key: "date", label: "Date", kind: "date", more: true },
  ],
  fields: [{ key: "reference", label: "Reference", kind: "text", hint: "The bank's transaction number" }],
  perms: { update: "packages:update", delete: "packages:delete", export: "packages:export", run: "packages:update" },
  restorable: true,
  rowAction: { label: "Confirm payment", icon: "check" },
  emptyHint: "Payments appear when customers check out.",
};
