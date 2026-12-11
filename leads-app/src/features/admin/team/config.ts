import type { ResourceConfig } from "@/lib/admin/resource";

export const teamConfig: ResourceConfig = {
  resource: "team",
  title: "Team",
  sub: "LEADS staff · deactivate, never delete",
  noun: "person",
  columns: [
    { key: "person", label: "Person", type: "title", sort: "person" },
    { key: "last", label: "Last active", type: "text", sort: "last" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "deactivated", label: "Deactivated" },
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "email", label: "Email", kind: "email", createOnly: true, required: true },
  ],
  addLabel: "Invite person",
  canEdit: true,
  rowAction: {},
};
