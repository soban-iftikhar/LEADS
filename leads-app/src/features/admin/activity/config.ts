import { SECTIONS } from "@/lib/admin/activity";
import type { ResourceConfig } from "@/lib/admin/resource";

export const activityConfig: ResourceConfig = {
  resource: "activity",
  title: "Activity log",
  sub: "Everything that changed, read only",
  noun: "entry",
  columns: [
    { key: "id", label: "Entry ID", type: "text", fixed: true },
    { key: "when", label: "When", type: "text", sort: "when", fixed: true },
    { key: "who", label: "Who", type: "text" },
    { key: "section", label: "Where", type: "text" },
    { key: "action", label: "Action", type: "text", sort: "action", off: true },
    { key: "what", label: "What", type: "text", fixed: true },
  ],
  filters: [
    { key: "section", label: "Where", kind: "select", options: SECTIONS.map((s) => ({ value: s.toLowerCase(), label: s })) },
    { key: "who", label: "Who", kind: "select" },
    { key: "when", label: "When", kind: "date" },
    { key: "action", label: "Action", kind: "text", more: true },
  ],
  perms: { export: "audit:export" },
  emptyHint: "Changes made in the admin are listed here.",
};
