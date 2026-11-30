import type { ResourceConfig } from "@/lib/admin/resource";

export const campaignsConfig: ResourceConfig = {
  resource: "campaigns",
  title: "Campaigns",
  sub: "One per listing",
  noun: "campaign",
  columns: [
    { key: "listing", label: "Listing", type: "title", sort: "listing" },
    { key: "channel", label: "Channel", type: "pill" },
    { key: "sent", label: "Sent", type: "num", right: true },
    { key: "replies", label: "Replies", type: "num", right: true },
    { key: "leads", label: "Leads", type: "num", right: true },
    { key: "status", label: "Status", type: "pill", sort: "status" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "running", label: "Running" },
    { value: "paused", label: "Paused" },
    { value: "planned", label: "Planned" },
    { value: "finished", label: "Finished" },
  ],
  filter: { label: "Channel", options: [{ value: "api", label: "Cloud API" }, { value: "link", label: "WhatsApp link" }] },
  canArchive: true,
  rowAction: {},
  emptyHint: "A campaign starts when a customer's package is paid.",
};
