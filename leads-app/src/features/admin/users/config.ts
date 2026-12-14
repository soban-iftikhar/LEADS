import type { ResourceConfig } from "@/lib/admin/resource";
import { YES_NO } from "@/lib/options";

const AGENCY = { key: "kind", in: ["AGENCY"] };
const KINDS = [
  { value: "OWNER", label: "Owner" },
  { value: "AGENT", label: "Agent" },
  { value: "AGENCY", label: "Agency" },
  { value: "STAFF", label: "Staff" },
];

export const usersConfig: ResourceConfig = {
  resource: "users",
  title: "Users",
  sub: "Everyone who can open the panel",
  noun: "user",
  columns: [
    { key: "id", label: "User ID", type: "text", fixed: true },
    { key: "name", label: "Full name", type: "text", sort: "name", fixed: true },
    { key: "email", label: "Email", type: "text", sort: "email" },
    { key: "type", label: "Type", type: "pill", sort: "type" },
    { key: "phone", label: "WhatsApp", type: "text" },
    { key: "agency", label: "Agency name", type: "text", off: true },
    { key: "city", label: "City", type: "text", sort: "city", off: true },
    { key: "listings", label: "Listings", type: "num" },
    { key: "leads", label: "Leads", type: "num", off: true },
    { key: "source", label: "Added by", type: "pill", sort: "source" },
    { key: "joined", label: "Joined", type: "text", sort: "joined" },
    { key: "last", label: "Last login", type: "text", sort: "last" },
    { key: "emailOk", label: "Email confirmed", type: "pill", off: true },
    { key: "phoneOk", label: "WhatsApp confirmed", type: "pill", off: true },
    { key: "approved", label: "Approved on", type: "text", off: true },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "waiting", label: "Waiting for approval" },
    { value: "disabled", label: "Blocked" },
  ],
  filters: [
    { key: "type", label: "Type", kind: "select", options: KINDS },
    { key: "city", label: "City", kind: "select" },
    {
      key: "source",
      label: "Added by",
      kind: "select",
      options: [
        { value: "ADMIN", label: "Admin" },
        { value: "WEBSITE", label: "Website" },
      ],
    },
    { key: "email", label: "Email confirmed", kind: "select", options: YES_NO, more: true },
    { key: "whatsapp", label: "WhatsApp confirmed", kind: "select", options: YES_NO, more: true },
    { key: "hasListings", label: "Has listings", kind: "select", options: YES_NO, more: true },
    { key: "joined", label: "Joined", kind: "date", more: true },
    { key: "login", label: "Last login", kind: "date", more: true },
  ],
  fields: [
    {
      key: "kind",
      label: "Type",
      kind: "select",
      required: true,
      options: [
        { value: "OWNER", label: "Owner" },
        { value: "AGENT", label: "Agent (one person)" },
        { value: "AGENCY", label: "Agency (an office)" },
        { value: "STAFF", label: "Staff (LEADS team)" },
      ],
    },
    { key: "name", label: "Full name", kind: "text", required: true },
    { key: "email", label: "Email", kind: "email", required: true },
    { key: "agencyName", label: "Agency name", kind: "text", required: true, when: AGENCY, section: "Agency details" },
    { key: "officeAddress", label: "Office address", kind: "text", when: AGENCY },
    { key: "officePhone", label: "Office phone", kind: "tel", when: AGENCY },
    { key: "officeHours", label: "Office hours", kind: "text", when: AGENCY, hint: "For example: Mon to Sat, 10 am to 7 pm" },
  ],
  addLabel: "Add user",
  perms: { create: "users:create", update: "users:update", delete: "users:delete", export: "users:export", toggle: "users:update", run: "users:approve" },
  deleteText: "Their login, name, email and number are removed for good and their listings are taken down. Orders and leads are kept. To only stop them logging in, set them to Blocked.",
  toggle: { on: "Active", off: "Blocked" },
  rowAction: { label: "Review", icon: "task" },
  emptyHint: "People appear here when they sign up or you add them.",
};
