import type { ResourceConfig } from "@/lib/admin/resource";
import { ADMIN_ROLES } from "@/lib/admin/team";

const ROLES = Object.entries(ADMIN_ROLES).map(([value, label]) => ({ value, label }));

export const teamConfig: ResourceConfig = {
  resource: "team",
  title: "Team",
  sub: "People who can open admin · deactivate, never delete",
  noun: "person",
  columns: [
    { key: "person", label: "Person", type: "title", sort: "person" },
    { key: "role", label: "Role", type: "pill", sort: "role" },
    { key: "last", label: "Last active", type: "text", sort: "last" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "deactivated", label: "Deactivated" },
  ],
  filter: { label: "Role", options: ROLES.map((r) => ({ value: r.value.toLowerCase(), label: r.label })) },
  fields: [
    { key: "name", label: "Name", kind: "text", required: true },
    { key: "email", label: "Email", kind: "email", createOnly: true, required: true },
    { key: "role", label: "Role", kind: "select", options: ROLES },
  ],
  addLabel: "Invite person",
  canEdit: true,
  rowAction: {},
};
