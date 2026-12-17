import type { Field, Filter, ResourceConfig } from "@/lib/admin/resource";
import { CATEGORY, SIZE_UNIT } from "@/lib/labels";
import { YES_NO } from "@/lib/options";
import { PROPERTY_TYPES } from "@/lib/property-types";

/** Property types (DR-57), each named with its form type so the right one is easy to pick. */
const TYPE_OPTIONS = PROPERTY_TYPES.map((t) => ({ value: t.slug, label: `${t.label} (${CATEGORY[t.form] ?? t.form})` }));
const BEDS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

const LISTING_STATE = { APPROVED: "Live", NEEDS_INFO: "Needs info", PAUSED: "Paused", REJECTED: "Rejected", ARCHIVED: "Removed by customer", SOLD: "Sold", UNDER_REVIEW: "Waiting" };

// the review queue shares these (review-queue/config.ts)
export const listingTabs = [{ value: "all", label: "All" }, ...Object.entries(CATEGORY).map(([value, label]) => ({ value: value.toLowerCase(), label }))];
export const listingFilters: Filter[] = [
  { key: "city", label: "City", kind: "select" },
  { key: "area", label: "Area", kind: "select" },
  {
    key: "customer",
    label: "Customer type",
    kind: "select",
    more: true,
    options: [
      { value: "OWNER", label: "Owner" },
      { value: "AGENT", label: "Agent" },
      { value: "AGENCY", label: "Agency" },
    ],
  },
  { key: "sub", label: "Property type", kind: "select", options: TYPE_OPTIONS },
  { key: "beds", label: "Beds", kind: "select", options: BEDS, more: true },
  { key: "price", label: "Price (PKR)", kind: "range", more: true },
  { key: "size", label: "Size (sq ft)", kind: "range", more: true },
  { key: "added", label: "Added", kind: "date", more: true },
];

const choices = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

export const listingFields: Field[] = [
  { key: "customerId", label: "Customer", kind: "select", createOnly: true, required: true, hint: "Who the listing belongs to" },
  { key: "state", label: "Approval", kind: "select", editOnly: true, hint: "A live listing can be paused or sold. Waiting ones are decided with Review", options: choices(LISTING_STATE) },
  { key: "category", label: "Type", kind: "select", required: true, options: choices(CATEGORY) },
  { key: "subType", label: "Property type", kind: "select", options: TYPE_OPTIONS, hint: "Shop, office, upper portion…; it must belong to the Type" },
  { key: "sizeValue", label: "Size", kind: "number", required: true },
  { key: "sizeUnit", label: "Size unit", kind: "select", required: true, options: choices(SIZE_UNIT) },
  { key: "localityId", label: "Area", kind: "select", required: true },
  { key: "addressText", label: "Address", kind: "text" },
  { key: "pricePkr", label: "Price (PKR)", kind: "number", required: true, hint: "1,20,00,000 or 1.2 Cr both work" },
  { key: "bedrooms", label: "Beds", kind: "number" },
  { key: "bathrooms", label: "Baths", kind: "number" },
  { key: "ownerName", label: "Owner's name", kind: "text", hint: "Only our team sees this" },
  { key: "description", label: "Description", kind: "textarea" },
];

export const listingsConfig: ResourceConfig = {
  resource: "listings",
  title: "All listings",
  sub: "Properties customers want leads for",
  noun: "listing",
  columns: [
    { key: "id", label: "Listing ID", type: "text", fixed: true },
    { key: "title", label: "Title", type: "text", sort: "title", fixed: true },
    { key: "type", label: "Type", type: "text", sort: "type" },
    { key: "area", label: "Area", type: "text", sort: "area" },
    { key: "city", label: "City", type: "text", sort: "city" },
    { key: "size", label: "Size", type: "text", sort: "size" },
    { key: "beds", label: "Beds", type: "num", off: true },
    { key: "baths", label: "Baths", type: "num", off: true },
    { key: "price", label: "Price", type: "money", sort: "price" },
    { key: "customer", label: "Customer", type: "text", sort: "customer" },
    { key: "customerType", label: "Customer type", type: "text", off: true },
    { key: "leads", label: "Leads", type: "num", off: true },
    { key: "photos", label: "Photos", type: "num", off: true },
    { key: "added", label: "Added", type: "text", sort: "added", off: true },
    { key: "published", label: "Published", type: "text", sort: "published" },
    { key: "approval", label: "Approval", type: "pill", sort: "approval", fixed: true },
    { key: "status", label: "Status", type: "status", fixed: true },
  ],
  tabs: listingTabs,
  filters: [
    {
      key: "approval",
      label: "Approval",
      kind: "select",
      options: [
        { value: "live", label: "Live" },
        { value: "waiting", label: "Waiting" },
        { value: "info", label: "Needs info" },
        { value: "paused", label: "Paused" },
        { value: "sold", label: "Sold" },
        { value: "rejected", label: "Rejected" },
        { value: "removed", label: "Removed by customer" },
      ],
    },
    ...listingFilters,
    { key: "published", label: "Published", kind: "date", more: true },
    { key: "blocked", label: "Blocked", kind: "select", options: YES_NO, more: true },
  ],
  fields: listingFields,
  addLabel: "Add listing",
  perms: { create: "listings:create", update: "listings:update", delete: "listings:delete", export: "listings:export", toggle: "listings:update", run: "listings:approve" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
  rowAction: { label: "Review", icon: "task" },
  emptyHint: "Listings appear here when customers add them.",
};
