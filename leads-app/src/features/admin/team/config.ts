import type { ResourceConfig } from "@/lib/admin/resource";

export const teamConfig: ResourceConfig = {
  resource: "team",
  title: "Team",
  sub: "Who can sign in to admin, and with which role",
  noun: "member",
  columns: [
    { key: "member", label: "Member", type: "title", sort: "member" },
    { key: "role", label: "Role", type: "pill" },
    { key: "twofa", label: "2-step", type: "text" },
    { key: "lastLogin", label: "Last sign-in", type: "text", sort: "lastLogin" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "off", label: "Off" },
  ],
  fields: [
    { key: "name", label: "Full name", kind: "text", required: true },
    { key: "email", label: "Email", kind: "email", required: true, createOnly: true, hint: "They sign in with this. It can't change later." },
    { key: "roleId", label: "Role", kind: "select", required: true, hint: "What they can see and do. Edit roles under Roles & permissions." },
    { key: "status", label: "Status", kind: "select", options: [{ value: "active", label: "Active" }, { value: "off", label: "Off" }], hint: "Off: signed out now and can't sign in." },
  ],
  addLabel: "Add member",
  canEdit: true,
  emptyHint: "No team members match.",
};
