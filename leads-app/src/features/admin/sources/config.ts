import type { ResourceConfig } from "@/lib/admin/resource";

export const sourcesConfig: ResourceConfig = {
  resource: "sources",
  title: "Sources",
  sub: "Property portals we crawl",
  noun: "source",
  columns: [
    { key: "portal", label: "Portal", type: "title" },
    { key: "records", label: "Records today", type: "num", right: true },
    { key: "success", label: "Success", type: "text", right: true },
    { key: "last", label: "Last run", type: "text" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "running", label: "Running" },
    { value: "blocked", label: "Blocked" },
    { value: "off", label: "Off" },
  ],
  fields: [
    { key: "name", label: "Portal", kind: "text", required: true },
    { key: "status", label: "Status", kind: "select", options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }], hint: "Off: skipped by every crawl until turned on" },
    { key: "requestsPerMinute", label: "Requests per minute", kind: "number", hint: "Lower it if the portal starts blocking us" },
  ],
  canEdit: true,
  rowAction: { bulk: true },
  emptyHint: "No portals configured. Run python scripts/seed_config.py.",
};
