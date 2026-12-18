import type { ResourceConfig } from "@/lib/admin/resource";

// The first choice of each is the default (the outreach worker's own defaults).
const PRICE_WINDOWS = [25, 10, 15, 20, 30, 40, 50].map((n) => ({ value: String(n), label: `Within ${n}%` }));
const RADII = [5, 2, 3, 10, 15, 25].map((n) => ({ value: String(n), label: `Within ${n} km` }));
const TYPES = [
  { value: "no", label: "Similar types too (a portion for a house)" },
  { value: "yes", label: "Only this exact type" },
];

export const campaignsConfig: ResourceConfig = {
  resource: "campaigns",
  title: "Campaigns",
  sub: "One for every paid package",
  noun: "campaign",
  columns: [
    { key: "id", label: "Campaign ID", type: "text", fixed: true },
    { key: "property", label: "Property", type: "text", sort: "property", fixed: true },
    { key: "listing", label: "Listing ID", type: "text" },
    { key: "order", label: "Order ID", type: "text", off: true },
    { key: "area", label: "Area", type: "text", off: true },
    { key: "customer", label: "Customer", type: "text", sort: "customer" },
    { key: "channel", label: "Channel", type: "text" },
    { key: "targets", label: "Buyers picked", type: "num", sort: "targets", off: true },
    { key: "sent", label: "Sent", type: "num" },
    { key: "replies", label: "Replies", type: "num" },
    { key: "leads", label: "Leads", type: "num" },
    { key: "started", label: "Started", type: "text", sort: "started" },
    { key: "ended", label: "Ended", type: "text", sort: "ended", off: true },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "running", label: "Running" },
    { value: "paused", label: "Paused" },
    { value: "planned", label: "Planned" },
    { value: "finished", label: "Finished" },
  ],
  filters: [
    {
      key: "channel",
      label: "Channel",
      kind: "select",
      options: [
        { value: "WA_API", label: "Cloud API" },
        { value: "WA_LINK", label: "WhatsApp link" },
      ],
    },
    { key: "city", label: "City", kind: "select" },
    { key: "area", label: "Area", kind: "select" },
    { key: "started", label: "Started", kind: "date", more: true },
    { key: "ended", label: "Ended", kind: "date", more: true },
  ],
  fields: [
    { key: "orderId", label: "Package", kind: "select", createOnly: true, required: true, hint: "Paid packages on live listings that have no campaign running yet" },
    { key: "priceWindow", label: "Price range", kind: "select", options: PRICE_WINDOWS, hint: "People whose own property is priced within this much of the listing" },
    { key: "radiusKm", label: "Distance", kind: "select", options: RADII, hint: "How far from the listing, when both places are on the map" },
    { key: "sameType", label: "Property type", kind: "select", options: TYPES },
  ],
  addLabel: "New campaign",
  formHref: "/admin/outreach/campaigns",
  perms: { create: "campaigns:create", update: "campaigns:update", delete: "campaigns:delete", export: "campaigns:view", toggle: "campaigns:run" },
  restorable: true,
  toggle: { on: "Running", off: "Paused" },
  emptyHint: "A campaign starts when a customer's package is paid, or when you start one with New campaign.",
};
