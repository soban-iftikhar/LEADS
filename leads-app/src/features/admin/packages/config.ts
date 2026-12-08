import type { ResourceConfig } from "@/lib/admin/resource";

export const packagesConfig: ResourceConfig = {
  resource: "packages",
  title: "Packages",
  sub: "What customers can buy",
  noun: "package",
  columns: [
    { key: "package", label: "Package", type: "title", sort: "package" },
    { key: "leads", label: "Leads", type: "num", sort: "leads", right: true },
    { key: "price", label: "Price", type: "money", sort: "price", right: true },
    { key: "per", label: "Per lead", type: "money", right: true },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "sale", label: "On sale" },
    { value: "hidden", label: "Hidden" },
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "tagline", label: "One line", kind: "text", hint: "Shown under the name, like “For a single home”" },
    { key: "leadCount", label: "Leads", kind: "number", required: true },
    { key: "pricePkr", label: "Price (PKR)", kind: "number", required: true, hint: "1,20,000 or 1.2 Lac both work" },
    { key: "status", label: "Status", kind: "select", options: [{ value: "sale", label: "On sale" }, { value: "hidden", label: "Hidden" }] },
  ],
  addLabel: "New package",
  canEdit: true,
  canArchive: true,
};
