import type { ResourceConfig } from "@/lib/admin/resource";
import { YES_NO } from "@/lib/options";

const PURPOSES = [
  { value: "BUYER_CAMPAIGN", label: "Buyer outreach" },
  { value: "PROSPECT_SELLER", label: "Seller invite" },
  { value: "FOLLOW_UP", label: "Follow-up" },
  { value: "FORM_LINK", label: "Form link" },
  { value: "LEAD_DELIVERED", label: "Customer" },
];
const META = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
];

const LANGUAGES = [
  { value: "ROMAN_UR", label: "Roman Urdu" },
  { value: "EN", label: "English" },
];

export const templatesConfig: ResourceConfig = {
  resource: "templates",
  title: "Templates",
  sub: "WhatsApp messages",
  noun: "template",
  columns: [
    { key: "id", label: "Template ID", type: "text", fixed: true },
    { key: "name", label: "Name", type: "text", sort: "name", fixed: true },
    { key: "purpose", label: "Used for", type: "text", sort: "purpose" },
    { key: "language", label: "Language", type: "text", sort: "language" },
    { key: "body", label: "Message", type: "long" },
    { key: "waName", label: "Cloud API name", type: "text", off: true },
    { key: "sent", label: "Sent", type: "num" },
    { key: "meta", label: "Meta status", type: "pill", sort: "meta" },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [{ value: "all", label: "All" }, ...META.map((m) => ({ value: m.value.toLowerCase(), label: m.label }))],
  filters: [
    { key: "purpose", label: "Used for", kind: "select", options: PURPOSES },
    { key: "language", label: "Language", kind: "select", options: LANGUAGES },
    { key: "active", label: "Active", kind: "select", options: YES_NO },
  ],
  fields: [
    { key: "key", label: "Name", kind: "text", required: true, hint: "Lowercase, like buyer_first_touch" },
    { key: "purpose", label: "Used for", kind: "select", options: PURPOSES },
    { key: "language", label: "Language", kind: "select", options: LANGUAGES },
    { key: "body", label: "Message", kind: "textarea", required: true, hint: "Placeholders in double braces: {{buyer_name}}, {{listing_title}}" },
    { key: "waTemplateName", label: "Cloud API template name", kind: "text" },
    { key: "metaStatus", label: "Meta status", kind: "select", options: META },
  ],
  addLabel: "New template",
  formHref: "/admin/outreach/templates",
  perms: { create: "campaigns:create", update: "campaigns:update", delete: "campaigns:delete", export: "campaigns:view", toggle: "campaigns:update" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
};
