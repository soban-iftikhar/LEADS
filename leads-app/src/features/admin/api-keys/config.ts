import type { ResourceConfig } from "@/lib/admin/resource";

const PROVIDERS = [
  { value: "gemini", label: "Gemini (AI)" },
  { value: "whatsapp", label: "WhatsApp Cloud API" },
  { value: "resend", label: "Resend (email)" },
  { value: "cloudinary", label: "Cloudinary (photos)" },
  { value: "safepay", label: "Safepay (payments)" },
  { value: "crawler_proxy", label: "Crawler proxy" },
  { value: "google_maps", label: "Google Maps" },
];

export const apiKeysConfig: ResourceConfig = {
  resource: "keys",
  title: "API keys",
  sub: "Database, session and encryption keys stay on the server and are not shown here",
  noun: "key",
  columns: [
    { key: "id", label: "Key ID", type: "text", fixed: true },
    { key: "service", label: "Service", type: "text", sort: "service", fixed: true },
    { key: "purpose", label: "Used for", type: "text" },
    { key: "key", label: "Key", type: "text" },
    { key: "changed", label: "Changed", type: "text", sort: "changed" },
    { key: "tested", label: "Last tested", type: "text", sort: "tested" },
    { key: "state", label: "Status", type: "pill", sort: "state", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "connected", label: "Connected" },
    { value: "expired", label: "Expired" },
    { value: "not_set", label: "Not set" },
  ],
  fields: [
    {
      key: "service",
      label: "Provider",
      kind: "select",
      options: PROVIDERS,
    },
    { key: "label", label: "Service", kind: "text", required: true },
    { key: "purpose", label: "Used for", kind: "text", required: true },
    { key: "key", label: "Key", kind: "text", hint: "Stored encrypted; only the last 4 characters are shown. Leave empty to keep the current key. The Gemini key is used from here; the other services use the keys in the server's environment." },
  ],
  addLabel: "Add key",
  filters: [
    { key: "provider", label: "Provider", kind: "select", options: PROVIDERS },
    { key: "changed", label: "Changed", kind: "date" },
    { key: "tested", label: "Last tested", kind: "date", more: true },
  ],
  formHref: "/admin/settings/keys",
  perms: { create: "settings:update", update: "settings:update", delete: "settings:update", export: "settings:view", run: "settings:update" },
  restorable: true,
  rowAction: { label: "Test", icon: "zap" },
};
