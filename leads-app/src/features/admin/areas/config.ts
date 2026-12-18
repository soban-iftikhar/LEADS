import type { ResourceConfig } from "@/lib/admin/resource";
import { YES_NO } from "@/lib/options";

const KINDS = [
  { value: "SECTOR", label: "Sector" },
  { value: "SOCIETY", label: "Society" },
  { value: "AREA", label: "Area" },
];

export const areasConfig: ResourceConfig = {
  resource: "areas",
  title: "Areas",
  sub: "Where we crawl and run campaigns",
  noun: "area",
  columns: [
    { key: "id", label: "Area ID", type: "text", fixed: true },
    { key: "area", label: "Area", type: "text", sort: "area", fixed: true },
    { key: "city", label: "City", type: "text", sort: "city" },
    { key: "kind", label: "Type", type: "text", sort: "kind" },
    { key: "parent", label: "Part of", type: "text", off: true },
    { key: "price", label: "Price per marla", type: "money" },
    { key: "listings", label: "On the portals", type: "num", sort: "listings" },
    { key: "ours", label: "On LEADS", type: "num", sort: "ours" },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "off", label: "Blocked" },
  ],
  filters: [
    { key: "city", label: "City", kind: "select" },
    { key: "kind", label: "Type", kind: "select", options: KINDS },
    { key: "hasListings", label: "Has listings", kind: "select", options: YES_NO },
  ],
  fields: [
    { key: "name", label: "Area name", kind: "text", required: true },
    { key: "regionId", label: "City", kind: "select", required: true },
    { key: "kind", label: "Type", kind: "select", options: KINDS },
    { key: "status", label: "Status", kind: "select", options: [{ value: "active", label: "Active" }, { value: "off", label: "Blocked" }], hint: "Blocked: no crawling or campaigns here." },
  ],
  addLabel: "Add area",
  formHref: "/admin/properties/areas",
  perms: { create: "settings:update", update: "settings:update", delete: "settings:update", export: "settings:view", toggle: "settings:update" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
};
