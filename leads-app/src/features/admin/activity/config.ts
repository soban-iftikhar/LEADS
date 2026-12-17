import { SECTIONS } from "@/lib/admin/activity";
import type { ResourceConfig } from "@/lib/admin/resource";

export const activityConfig: ResourceConfig = {
  resource: "activity",
  title: "Activity log",
  sub: "Who changed what in the admin, and when. Read only",
  noun: "entry",
  columns: [
    { key: "id", label: "Reference", type: "text", fixed: true },
    { key: "when", label: "Date and time", type: "text", sort: "when", fixed: true },
    { key: "who", label: "Done by", type: "text" },
    { key: "section", label: "Admin section", type: "text" },
    { key: "action", label: "Type of change", type: "text", sort: "action" },
    { key: "what", label: "What happened", type: "text", fixed: true },
  ],
  filters: [
    { key: "section", label: "Admin section", kind: "select", options: SECTIONS.map((s) => ({ value: s.toLowerCase(), label: s })) },
    { key: "who", label: "Done by", kind: "select" },
    { key: "when", label: "Date", kind: "date" },
    { key: "action", label: "Type of change", kind: "text", more: true },
  ],
  perms: { export: "audit:export" },
  emptyHint: "Changes made in the admin are listed here.",
};
