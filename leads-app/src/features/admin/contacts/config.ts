import type { ResourceConfig } from "@/lib/admin/resource";

export const contactsConfig: ResourceConfig = {
  resource: "contacts",
  title: "Contacts",
  sub: "Buyers and sellers we message · a few properties a month at most",
  noun: "contact",
  columns: [
    { key: "contact", label: "Contact", type: "title", sort: "contact" },
    { key: "type", label: "Type", type: "pill" },
    { key: "wants", label: "Looking for", type: "text" },
    { key: "month", label: "This month", type: "text" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "lead", label: "Lead" },
    { value: "replied", label: "Replied" },
    { value: "invited", label: "Invited" },
    { value: "dnc", label: "Do not contact" },
  ],
  filter: { label: "Type", options: [{ value: "buyer", label: "Buyer" }, { value: "seller", label: "Seller" }] },
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "phone", label: "WhatsApp", kind: "tel", createOnly: true, required: true, hint: "Stored encrypted; shown masked afterwards" },
    { key: "type", label: "Type", kind: "select", createOnly: true, options: [{ value: "buyer", label: "Buyer" }, { value: "seller", label: "Seller" }] },
    { key: "status", label: "Messages", kind: "select", options: [{ value: "ok", label: "Can message" }, { value: "dnc", label: "Do not contact" }] },
  ],
  addLabel: "Add contact",
  canEdit: true,
  canArchive: true,
};
