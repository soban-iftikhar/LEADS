import type { ResourceConfig } from "@/lib/admin/resource";

const TYPES = [
  { value: "buyer", label: "Buyer" },
  { value: "seller", label: "Seller" },
];

export const contactsConfig: ResourceConfig = {
  resource: "contacts",
  title: "Contacts",
  sub: "Buyers and sellers we message",
  noun: "contact",
  columns: [
    { key: "id", label: "Contact ID", type: "text", fixed: true },
    { key: "name", label: "Name", type: "text", sort: "name", fixed: true },
    { key: "phone", label: "WhatsApp", type: "text" },
    { key: "type", label: "Type", type: "pill" },
    { key: "source", label: "Found on", type: "text", sort: "source" },
    { key: "areas", label: "Wants areas", type: "long", off: true },
    { key: "asked", label: "Last campaign", type: "text", off: true },
    { key: "selling", label: "Selling", type: "long", off: true },
    { key: "properties", label: "Properties", type: "num", off: true },
    { key: "month", label: "Sent this month", type: "bar" },
    { key: "replies", label: "Replies", type: "num", off: true },
    { key: "leads", label: "Leads", type: "num", sort: "leads", off: true },
    { key: "added", label: "Added", type: "text", sort: "added" },
    { key: "stage", label: "Stage", type: "pill" },
    { key: "why", label: "Why not to contact", type: "text", off: true },
    { key: "status", label: "Messages", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "lead", label: "Lead" },
    { value: "replied", label: "Replied" },
    { value: "invited", label: "Invited" },
    { value: "dnc", label: "Do not contact" },
  ],
  filters: [
    { key: "type", label: "Type", kind: "select", options: TYPES },
    {
      key: "source",
      label: "Found on",
      kind: "select",
      options: [
        { value: "PORTAL_SELLER", label: "Property portal" },
        { value: "BUYER_SIGNUP", label: "Buyer site" },
        { value: "FORM", label: "Property form" },
        { value: "INQUIRY", label: "Enquiry" },
      ],
    },
    {
      key: "dnc",
      label: "Messages",
      kind: "select",
      options: [
        { value: "yes", label: "Can message" },
        { value: "no", label: "Do not contact" },
      ],
    },
    { key: "added", label: "Added", kind: "date", more: true },
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "phone", label: "WhatsApp", kind: "tel", createOnly: true, required: true, hint: "Stored encrypted; shown masked afterwards" },
    { key: "type", label: "Type", kind: "select", createOnly: true, options: TYPES },
    { key: "status", label: "Messages", kind: "select", options: [{ value: "ok", label: "Can message" }, { value: "dnc", label: "Do not contact" }] },
  ],
  addLabel: "Add contact",
  formHref: "/admin/outreach/contacts",
  perms: { create: "prospects:create", update: "prospects:update", delete: "prospects:delete", export: "prospects:export", toggle: "prospects:update" },
  restorable: true,
  toggle: { on: "Can message", off: "Do not contact" },
};
