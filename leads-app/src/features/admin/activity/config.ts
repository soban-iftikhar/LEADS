import { SECTIONS } from "@/lib/admin/activity";
import type { ResourceConfig } from "@/lib/admin/resource";

export const activityConfig: ResourceConfig = {
  resource: "activity",
  title: "Activity log",
  sub: "Everything that changed · read only",
  noun: "entry",
  columns: [
    { key: "when", label: "When", type: "text", sort: "when" },
    { key: "who", label: "Who", type: "title" },
    { key: "what", label: "What", type: "text" },
  ],
  filter: { label: "Where", options: SECTIONS.map((s) => ({ value: s.toLowerCase(), label: s })) },
  readOnly: true,
  emptyHint: "Changes made in the admin are listed here.",
};
