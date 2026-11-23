import type { ResourceConfig } from "@/lib/admin/resource";

export const leadsConfig: ResourceConfig = {
  resource: "leads",
  title: "All leads",
  sub: "Each lead is sold once",
  noun: "lead",
  columns: [
    { key: "buyer", label: "Buyer", type: "title", sort: "buyer" },
    { key: "property", label: "Property", type: "text", sort: "property" },
    { key: "customer", label: "Customer", type: "text", sort: "customer" },
    { key: "stage", label: "Stage", type: "pill", sort: "stage" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "new", label: "New" },
    { value: "contacted", label: "Contacted" },
    { value: "viewing", label: "Viewing" },
    { value: "won", label: "Won" },
    { value: "lost", label: "Lost" },
  ],
  filter: {
    label: "Source",
    options: [
      { value: "reply", label: "Campaign reply" },
      { value: "form", label: "Property form" },
      { value: "enquiry", label: "Buyer enquiry" },
    ],
  },
  canArchive: true,
  emptyHint: "Leads appear here as they are delivered.",
};
