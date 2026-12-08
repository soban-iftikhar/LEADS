import type { ResourceConfig } from "@/lib/admin/resource";

export const ordersConfig: ResourceConfig = {
  resource: "orders",
  title: "Orders",
  sub: "60-day packages · missed leads paid back",
  noun: "order",
  columns: [
    { key: "customer", label: "Customer", type: "title", sort: "customer" },
    { key: "plan", label: "Plan", type: "pill" },
    { key: "delivered", label: "Delivered", type: "bar", sort: "delivered" },
    { key: "left", label: "Days left", type: "num", sort: "left", right: true },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "On track" },
    { value: "behind", label: "Behind" },
    { value: "unpaid", label: "Awaiting payment" },
    { value: "done", label: "Done" },
  ],
  filter: { label: "Plan", options: [] },
  canArchive: true,
  emptyHint: "Orders appear when customers buy a package.",
};
