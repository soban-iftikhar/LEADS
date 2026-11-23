import type { ResourceConfig } from "@/lib/admin/resource";

export const apiKeysConfig: ResourceConfig = {
  resource: "keys",
  title: "API keys",
  sub: "Database, session and encryption keys stay on the server and are not shown here",
  noun: "key",
  columns: [
    { key: "service", label: "Service", type: "title", sort: "service" },
    { key: "key", label: "Key", type: "text" },
    { key: "changed", label: "Changed", type: "text", sort: "changed" },
    { key: "status", label: "Status", type: "pill" },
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
      options: [
        { value: "gemini", label: "Gemini (AI)" },
        { value: "whatsapp", label: "WhatsApp Cloud API" },
        { value: "resend", label: "Resend (email)" },
        { value: "cloudinary", label: "Cloudinary (photos)" },
        { value: "safepay", label: "Safepay (payments)" },
        { value: "crawler_proxy", label: "Crawler proxy" },
        { value: "google_maps", label: "Google Maps" },
      ],
    },
    { key: "label", label: "Service", kind: "text", required: true },
    { key: "purpose", label: "Used for", kind: "text", required: true },
    { key: "key", label: "Key", kind: "text", hint: "Stored encrypted; only the last 4 characters are shown. Leave empty to keep the current key." },
  ],
  addLabel: "Add key",
  canEdit: true,
  canArchive: true,
  rowAction: {},
};
