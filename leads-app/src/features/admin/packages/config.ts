import type { ResourceConfig } from "@/lib/admin/resource";
import { YES_NO } from "@/lib/options";

export const packagesConfig: ResourceConfig = {
  resource: "packages",
  title: "Packages",
  sub: "What customers can buy",
  noun: "package",
  columns: [
    { key: "id", label: "Package ID", type: "text", fixed: true },
    { key: "name", label: "Name", type: "text", sort: "name", fixed: true },
    { key: "tagline", label: "One line", type: "long" },
    { key: "leads", label: "Leads", type: "num", sort: "leads" },
    { key: "price", label: "Price", type: "money", sort: "price" },
    { key: "per", label: "Per lead", type: "money" },
    { key: "days", label: "Delivery days", type: "num" },
    { key: "sold", label: "Sold", type: "num", sort: "sold" },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "sale", label: "Active" },
    { value: "hidden", label: "Blocked" },
  ],
  filters: [
    { key: "sold", label: "Sold before", kind: "select", options: YES_NO },
    { key: "leads", label: "Leads", kind: "range", more: true },
    { key: "price", label: "Price (PKR)", kind: "range", more: true },
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", required: true, placeholder: "Starter", section: "Package" },
    { key: "tagline", label: "One line", kind: "text", hint: "Shown under the name, like “For a single home”" },
    { key: "leadCount", label: "Leads", kind: "number", required: true },
    { key: "pricePkr", label: "Price (PKR)", kind: "number", required: true, hint: "1,20,000 or 1.2 Lac both work" },
    { key: "deliveryDays", label: "Delivery window (days)", kind: "number", required: true, default: "60", hint: "Leads not delivered in this time are paid back as cashback. Orders already sold keep their own window" },
    { key: "status", label: "Status", kind: "select", options: [{ value: "sale", label: "Active" }, { value: "hidden", label: "Blocked" }] },
  ],
  addLabel: "New package",
  formHref: "/admin/settings/packages",
  perms: { create: "settings:update", update: "settings:update", delete: "settings:update", export: "settings:view", toggle: "settings:update" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
};
