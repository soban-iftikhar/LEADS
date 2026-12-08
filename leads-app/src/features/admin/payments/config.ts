import type { ResourceConfig } from "@/lib/admin/resource";

export const paymentsConfig: ResourceConfig = {
  resource: "payments",
  title: "Payments",
  sub: "Money in and cashback out",
  noun: "payment",
  columns: [
    { key: "customer", label: "Customer", type: "title", sort: "customer" },
    { key: "amount", label: "Amount", type: "money", sort: "amount", right: true },
    { key: "method", label: "Method", type: "pill" },
    { key: "date", label: "Date", type: "text", sort: "date" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "paid", label: "Paid" },
    { value: "pending", label: "Pending" },
    { value: "failed", label: "Failed" },
    { value: "refunded", label: "Refunded" },
  ],
  filter: { label: "Method", options: [] },
  canArchive: true,
  rowAction: {},
  emptyHint: "Payments appear when customers check out.",
};
