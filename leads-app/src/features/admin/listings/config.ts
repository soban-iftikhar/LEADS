import type { Field, Filter, ResourceConfig } from "@/lib/admin/resource";
import { CATEGORY, SIZE_UNIT } from "@/lib/labels";
import { APPROVED_BY, FACT_TYPES, FURNISHING, type TypedFact } from "@/lib/listing-facts";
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

/** Shown only for the types that have the fact: a plot has no rooms, floors or furnishing. */
const has = (fact: TypedFact) => ({ key: "category", in: [...FACT_TYPES[fact]] });
const YES_OR_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

/** app.listings, column for column; the form type and price, size and area are needed to go to review. */
export const listingFields: Field[] = [
  { key: "customerId", label: "Customer", kind: "select", createOnly: true, required: true, hint: "Who the listing belongs to", section: "Owner" },
  { key: "ownerName", label: "Owner's name", kind: "text", hint: "When an agent or agency lists for someone. Only our team sees this" },
  { key: "state", label: "Approval", kind: "select", editOnly: true, hint: "The customer is told when it changes", options: choices(LISTING_STATE) },
  { key: "stateNote", label: "Reason", kind: "textarea", editOnly: true, when: { key: "state", in: ["NEEDS_INFO", "REJECTED"] }, hint: "Needed when you change it to this. The customer reads it" },

  { key: "category", label: "Type", kind: "select", required: true, options: choices(CATEGORY), section: "Property" },
  { key: "subType", label: "Property type", kind: "select", options: TYPE_OPTIONS, placeholder: "Not set", hint: "Shop, office, upper portion…; it must belong to the Type" },
  { key: "pricePkr", label: "Price (PKR)", kind: "number", required: true, hint: "1,20,00,000 or 1.2 Cr both work" },
  { key: "sizeValue", label: "Size", kind: "number", required: true, placeholder: "10" },
  { key: "sizeUnit", label: "Size unit", kind: "select", required: true, options: choices(SIZE_UNIT) },

  { key: "localityId", label: "Area", kind: "select", required: true, hint: "Its city comes with the area", section: "Location" },
  { key: "addressText", label: "Address", kind: "text", placeholder: "House 12, Street 4" },

  { key: "bedrooms", label: "Beds", kind: "number", when: has("bedrooms"), section: "Features" },
  { key: "bathrooms", label: "Baths", kind: "number", when: has("bathrooms"), hint: "Washrooms, for a shop or office" },
  { key: "parkingSpaces", label: "Parking", kind: "number", when: has("parkingSpaces"), hint: "How many cars fit in the garage or porch" },
  { key: "storeys", label: "Storeys", kind: "number", when: has("storeys"), hint: "How many floors the building has" },
  { key: "floor", label: "Floor", kind: "number", when: has("floor"), hint: "The floor it is on; 0 is the ground floor" },
  { key: "totalFloors", label: "Floors in the building", kind: "number", when: has("totalFloors") },
  { key: "yearBuilt", label: "Year built", kind: "number", when: has("yearBuilt"), placeholder: "2018" },
  { key: "furnishing", label: "Furnishing", kind: "select", when: has("furnishing"), placeholder: "Not set", options: choices(FURNISHING) },
  { key: "approvedBy", label: "Approved by", kind: "select", placeholder: "Not set", options: choices(APPROVED_BY) },
  { key: "possession", label: "Possession", kind: "select", placeholder: "Not set", options: YES_OR_NO, hint: "Can the buyer move in or build now" },
  { key: "installments", label: "On installments", kind: "select", placeholder: "Not set", options: YES_OR_NO },
  { key: "isCorner", label: "Corner", kind: "check" },
  { key: "isParkFacing", label: "Park facing", kind: "check" },
  { key: "isBoulevard", label: "On a boulevard", kind: "check" },

  { key: "description", label: "Description", kind: "textarea", section: "Description", placeholder: "What a buyer should know about this property" },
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
  formHref: "/admin/listings",
  formSub: "A property a customer is selling. It goes to Review once added",
  perms: { create: "listings:create", update: "listings:update", delete: "listings:delete", export: "listings:export", toggle: "listings:update", move: "listings:approve", run: "listings:approve" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
  moveColumn: "approval",
  rowAction: { label: "Review", icon: "task" },
  emptyHint: "Listings appear here when customers add them.",
};
