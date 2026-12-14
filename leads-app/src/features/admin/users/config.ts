import { can, type Grants } from "@/lib/access/modules";
import type { ResourceConfig } from "@/lib/admin/resource";

const AGENCY = { key: "kind", in: ["AGENCY"] };

export const usersConfig: ResourceConfig = {
  resource: "users",
  title: "Users",
  sub: "Everyone who can open the panel. Disable an account instead of deleting it.",
  noun: "user",
  columns: [
    { key: "user", label: "User", type: "title", sort: "user" },
    { key: "type", label: "Type", type: "pill" },
    { key: "joined", label: "Joined", type: "text", sort: "joined" },
    { key: "last", label: "Last login", type: "text", sort: "last" },
    { key: "status", label: "Status", type: "pill" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "waiting", label: "Waiting" },
    { value: "active", label: "Active" },
    { value: "disabled", label: "Disabled" },
  ],
  filter: {
    label: "Type",
    options: [
      { value: "owner", label: "Owner" },
      { value: "agent", label: "Agent" },
      { value: "agency", label: "Agency" },
      { value: "staff", label: "Staff" },
    ],
  },
  fields: [
    {
      key: "kind",
      label: "Type",
      kind: "select",
      createOnly: true,
      required: true,
      hint: "Can't be changed later",
      options: [
        { value: "OWNER", label: "Owner" },
        { value: "AGENT", label: "Agent (one person)" },
        { value: "AGENCY", label: "Agency (an office)" },
        { value: "STAFF", label: "Staff (LEADS team)" },
      ],
    },
    { key: "name", label: "Full name", kind: "text", required: true },
    { key: "email", label: "Email", kind: "email", createOnly: true, required: true },
    { key: "agencyName", label: "Agency name", kind: "text", required: true, when: AGENCY, section: "Agency details" },
    { key: "officeAddress", label: "Office address", kind: "text", when: AGENCY },
    { key: "officePhone", label: "Office phone", kind: "tel", when: AGENCY },
    { key: "officeHours", label: "Office hours", kind: "text", when: AGENCY, hint: "For example: Mon to Sat, 10 am to 7 pm" },
  ],
  addLabel: "Add user",
  rowAction: {},
  emptyHint: "People appear here when they sign up or you add them.",
};

/** The list as one person may use it: buttons they have no permission for are left out. */
export const usersConfigFor = (g: Grants): ResourceConfig => ({
  ...usersConfig,
  addLabel: can(g, "users", "create") ? usersConfig.addLabel : undefined,
  canEdit: can(g, "users", "update"),
  canExport: can(g, "users", "export"),
});
