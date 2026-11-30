import type { ResourceConfig } from "@/lib/admin/resource";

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

export const templatesConfig: ResourceConfig = {
  resource: "templates",
  title: "Templates",
  sub: "WhatsApp messages",
  noun: "template",
  columns: [
    { key: "template", label: "Template", type: "title", sort: "template" },
    { key: "sent", label: "Sent", type: "num", right: true },
    { key: "meta", label: "Meta status", type: "pill", sort: "meta" },
  ],
  tabs: [{ value: "all", label: "All" }, ...META.map((m) => ({ value: m.value.toLowerCase(), label: m.label }))],
  filter: { label: "Used for", options: PURPOSES.map((p) => ({ value: p.value.toLowerCase(), label: p.label })) },
  fields: [
    { key: "key", label: "Name", kind: "text", required: true, hint: "Lowercase, like buyer_first_touch" },
    { key: "purpose", label: "Used for", kind: "select", options: PURPOSES },
    { key: "language", label: "Language", kind: "select", options: [{ value: "ROMAN_UR", label: "Roman Urdu" }, { value: "EN", label: "English" }] },
    { key: "body", label: "Message", kind: "textarea", required: true, hint: "Placeholders in double braces: {{buyer_name}}, {{listing_title}}" },
    { key: "waTemplateName", label: "Cloud API template name", kind: "text" },
    { key: "metaStatus", label: "Meta status", kind: "select", options: META },
  ],
  addLabel: "New template",
  canEdit: true,
  canArchive: true,
};
