import type { ResourceConfig } from "@/lib/admin/resource";
import { REPEATS } from "@/lib/admin/schedule";

export const schedulesConfig: ResourceConfig = {
  resource: "schedules",
  title: "Schedules",
  sub: "When crawlers run by themselves",
  noun: "schedule",
  columns: [
    { key: "schedule", label: "Schedule", type: "title", sort: "schedule" },
    { key: "target", label: "What", type: "text" },
    { key: "repeat", label: "Repeats", type: "pill" },
    { key: "next", label: "Next run", type: "text", sort: "next" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "on", label: "On" },
    { value: "off", label: "Off" },
  ],
  filter: { label: "Repeats", options: REPEATS.map((r) => ({ value: r.value.toLowerCase(), label: r.label })) },
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "portals", label: "Sources", kind: "select" },
    { key: "target", label: "What", kind: "text", required: true, hint: "Like Islamabad · all, or G-13, B-17" },
    { key: "repeat", label: "Repeats", kind: "select", options: REPEATS.map((r) => ({ value: r.value, label: r.label })) },
    { key: "status", label: "Status", kind: "select", options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }] },
  ],
  addLabel: "New schedule",
  canEdit: true,
  canArchive: true,
  emptyHint: "No schedules. The nightly crawl still runs at 2 am.",
};
