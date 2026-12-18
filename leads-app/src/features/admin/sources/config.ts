import type { ResourceConfig } from "@/lib/admin/resource";

export const sourcesConfig: ResourceConfig = {
  resource: "sources",
  title: "Sources",
  sub: "Property portals we crawl",
  noun: "source",
  columns: [
    { key: "id", label: "Source ID", type: "text", fixed: true },
    { key: "name", label: "Portal", type: "text", sort: "name", fixed: true },
    { key: "cities", label: "Cities", type: "text" },
    { key: "records", label: "Records today", type: "num", sort: "records" },
    { key: "total", label: "Records in all", type: "num", sort: "total" },
    { key: "success", label: "Success", type: "text" },
    { key: "errors", label: "Errors last run", type: "num", off: true },
    { key: "speed", label: "Requests a minute", type: "num", sort: "speed" },
    { key: "last", label: "Last run", type: "text" },
    { key: "health", label: "Health", type: "pill", fixed: true },
    { key: "status", label: "Status", type: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "running", label: "Running" },
    { value: "blocked", label: "Failing" },
    { value: "off", label: "Blocked" },
  ],
  fields: [
    { key: "name", label: "Portal", kind: "text", required: true },
    { key: "status", label: "Status", kind: "select", options: [{ value: "on", label: "Active" }, { value: "off", label: "Blocked" }], hint: "Blocked: skipped by every crawl until turned on" },
    { key: "requestsPerMinute", label: "Requests per minute", kind: "number", hint: "Lower it if the portal starts blocking us" },
  ],
  filters: [{ key: "speed", label: "Requests a minute", kind: "range" }],
  formHref: "/admin/crawlers/sources",
  perms: { update: "crawl:update", export: "crawl:view", toggle: "crawl:update", run: "crawl:run" },
  toggle: { on: "Active", off: "Blocked" },
  rowAction: { label: "Run now", icon: "refresh" },
  emptyHint: "No portals configured. Run python scripts/seed_config.py.",
};
