import type { ResourceConfig } from "@/lib/admin/resource";
import { REPEATS } from "@/lib/admin/schedule";

export const schedulesConfig: ResourceConfig = {
  resource: "schedules",
  title: "Schedules",
  sub: "When crawlers run by themselves",
  noun: "schedule",
  columns: [
    { key: "id", label: "Schedule ID", type: "text", fixed: true },
    { key: "name", label: "Name", type: "text", sort: "name", fixed: true },
    { key: "sources", label: "Sources", type: "text" },
    { key: "target", label: "What", type: "text", sort: "target" },
    { key: "repeat", label: "Repeats", type: "text", sort: "repeat" },
    { key: "next", label: "Next run", type: "text", sort: "next" },
    { key: "added", label: "Added", type: "text", sort: "added", off: true },
    { key: "status", label: "Status", type: "status", sort: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "on", label: "Active" },
    { value: "off", label: "Blocked" },
  ],
  filters: [
    { key: "source", label: "Source", kind: "select" },
    { key: "repeat", label: "Repeats", kind: "select", options: REPEATS.map((r) => ({ value: r.value, label: r.label })) },
    { key: "next", label: "Next run", kind: "date", more: true },
    { key: "added", label: "Added", kind: "date", more: true },
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "portals", label: "Sources", kind: "select" },
    { key: "target", label: "What", kind: "text", required: true, hint: "Like Islamabad · all, or G-13, B-17" },
    { key: "repeat", label: "Repeats", kind: "select", options: REPEATS.map((r) => ({ value: r.value, label: r.label })) },
    { key: "status", label: "Status", kind: "select", options: [{ value: "on", label: "Active" }, { value: "off", label: "Blocked" }] },
  ],
  addLabel: "New schedule",
  perms: { create: "crawl:update", update: "crawl:update", delete: "crawl:update", export: "crawl:view", toggle: "crawl:update" },
  restorable: true,
  toggle: { on: "Active", off: "Blocked" },
  emptyHint: "No schedules. The nightly crawl still runs at 2 am.",
};
