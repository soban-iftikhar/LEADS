import { can, type Grants } from "@/lib/access/modules";
import type { ResourceConfig } from "@/lib/admin/resource";

export const buyersConfig: ResourceConfig = {
  resource: "buyers",
  title: "Buyers",
  sub: "People who signed in on the buyer site with their phone",
  noun: "buyer",
  columns: [
    { key: "buyer", label: "Buyer", type: "title", sort: "buyer" },
    { key: "saved", label: "Saved", type: "num", sort: "saved", right: true },
    { key: "contacted", label: "Contacts", type: "num", right: true },
    { key: "visits", label: "Visits", type: "num", sort: "visits", right: true },
    { key: "joined", label: "Joined", type: "text", sort: "joined" },
    { key: "last", label: "Last login", type: "text", sort: "last" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "disabled", label: "Disabled" },
  ],
  rowAction: {},
  emptyHint: "Buyers appear here once they verify their phone on the buyer site.",
};

export const visitsConfig: ResourceConfig = {
  resource: "visits",
  title: "Visits",
  sub: "Visits buyers asked for. The seller confirms them.",
  noun: "visit",
  columns: [
    { key: "buyer", label: "Buyer", type: "title", sort: "buyer" },
    { key: "property", label: "Property", type: "title" },
    { key: "seller", label: "Seller", type: "text" },
    { key: "when", label: "When", type: "text", sort: "when" },
    { key: "asked", label: "Asked", type: "text", sort: "asked" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "requested", label: "Waiting" },
    { value: "confirmed", label: "Confirmed" },
    { value: "cancelled", label: "Cancelled" },
  ],
  filter: {
    label: "Date",
    options: [
      { value: "upcoming", label: "Coming up" },
      { value: "past", label: "Past" },
    ],
  },
  readOnly: true,
  emptyHint: "No visits yet.",
};

export const supportConfig: ResourceConfig = {
  resource: "support",
  title: "Messages",
  sub: "Messages and complaints from the buyer site. Answer complaints within 48 hours.",
  noun: "message",
  columns: [
    { key: "from", label: "From", type: "title", sort: "from" },
    { key: "kind", label: "Type", type: "pill" },
    { key: "topic", label: "Topic", type: "text", sort: "topic" },
    { key: "age", label: "Received", type: "text", sort: "age" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "open", label: "Open" },
    { value: "closed", label: "Closed" },
  ],
  filter: {
    label: "Type",
    options: [
      { value: "complaint", label: "Complaint" },
      { value: "message", label: "Message" },
    ],
  },
  rowAction: {},
  emptyHint: "Nothing here yet.",
};

/** Export only for people who may export buyers. */
export const forBuyers = (config: ResourceConfig, g: Grants): ResourceConfig => ({ ...config, canExport: can(g, "buyers", "export") });
