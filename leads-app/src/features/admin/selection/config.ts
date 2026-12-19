import type { ResourceConfig } from "@/lib/admin/resource";
import { YES_NO } from "@/lib/options";

const BEDS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

export const selectionConfig: ResourceConfig = {
  resource: "selection",
  title: "Selection",
  sub: "Properties from the portals, best ones to invite first",
  noun: "property",
  columns: [
    { key: "id", label: "Property ID", type: "text", fixed: true },
    { key: "title", label: "Title", type: "long", sort: "title", fixed: true },
    { key: "portal", label: "Portal", type: "text", sort: "portal" },
    { key: "type", label: "Type", type: "text", sort: "type" },
    { key: "area", label: "Area", type: "text", sort: "area" },
    { key: "city", label: "City", type: "text", off: true },
    { key: "size", label: "Size", type: "text", sort: "size" },
    { key: "beds", label: "Beds", type: "num", off: true },
    { key: "baths", label: "Baths", type: "num", off: true },
    { key: "price", label: "Price", type: "money", sort: "price" },
    { key: "vs", label: "Against usual price", type: "text", sort: "vs" },
    { key: "score", label: "Score", type: "num", sort: "score" },
    { key: "seller", label: "Seller", type: "text", off: true },
    { key: "sellerType", label: "Seller type", type: "text", off: true },
    { key: "number", label: "Number known", type: "pill" },
    { key: "listed", label: "Listed", type: "text", sort: "listed", off: true },
    { key: "invitedOn", label: "Invited on", type: "text", off: true },
    { key: "status", label: "Status", type: "pill", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "new", label: "New" },
    { value: "invited", label: "Invited" },
    { value: "interested", label: "Said yes" },
    { value: "listed", label: "Listed" },
  ],
  filters: [
    { key: "area", label: "Area", kind: "select" },
    { key: "type", label: "Type", kind: "select" },
    { key: "portal", label: "Portal", kind: "select" },
    { key: "city", label: "City", kind: "select", more: true },
    {
      key: "seller",
      label: "Seller type",
      kind: "select",
      more: true,
      options: [
        { value: "agency", label: "Agency" },
        { value: "owner", label: "Owner" },
      ],
    },
    { key: "number", label: "Number known", kind: "select", options: YES_NO, more: true },
    { key: "beds", label: "Beds", kind: "select", options: BEDS, more: true },
    { key: "price", label: "Price (PKR)", kind: "range", more: true },
    { key: "size", label: "Size (sq ft)", kind: "range", more: true },
    { key: "listed", label: "Listed", kind: "date", more: true },
  ],
  perms: { delete: "selection:delete", export: "selection:view", run: "selection:update", move: "selection:update" },
  moveColumn: "status",
  restorable: true,
  rowAction: { label: "Invite", icon: "send", bulk: true },
  emptyHint: "Properties appear here after the next crawl.",
};
