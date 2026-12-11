import type { ResourceConfig } from "@/lib/admin/resource";

export const accountsConfig: ResourceConfig = {
  resource: "accounts",
  title: "Accounts",
  sub: "Agencies and owners who buy leads · suspend, never delete",
  noun: "account",
  columns: [
    { key: "customer", label: "Customer", type: "title", sort: "customer" },
    { key: "type", label: "Type", type: "pill" },
    { key: "listings", label: "Listings", type: "num", sort: "listings", right: true },
    { key: "leads", label: "Leads", type: "num", sort: "leads", right: true },
    { key: "spent", label: "Spent", type: "money", right: true },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "suspended", label: "Suspended" },
  ],
  filter: { label: "Type", options: [{ value: "agency", label: "Agency" }, { value: "agent", label: "Agent" }, { value: "owner", label: "Owner" }] },
  rowAction: {},
  emptyHint: "Customers appear here when they sign up.",
};
