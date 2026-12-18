import { listingFields, listingFilters, listingTabs } from "@/features/admin/listings/config";
import type { ResourceConfig } from "@/lib/admin/resource";

export const reviewConfig: ResourceConfig = {
  resource: "review",
  title: "Review queue",
  sub: "Approve within 24 hours, oldest first",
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
    { key: "photos", label: "Photos", type: "num" },
    { key: "added", label: "Added", type: "text", sort: "added", off: true },
    { key: "waiting", label: "Waiting since", type: "text", sort: "waiting", fixed: true },
  ],
  tabs: listingTabs,
  filters: listingFilters,
  fields: listingFields,
  addLabel: "Add listing",
  formHref: "/admin/listings",
  perms: { create: "listings:create", update: "listings:update", delete: "listings:delete", export: "listings:export", run: "listings:approve" },
  restorable: true,
  rowAction: { label: "Review", icon: "task" },
  emptyHint: "Nothing waiting. New listings show up here when customers submit them.",
};
