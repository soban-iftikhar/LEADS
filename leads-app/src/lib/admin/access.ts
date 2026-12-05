/**
 * Admin access rights. Every admin team member has one role (app.admin_roles); a role is a set
 * of "module:action" grants. The system role "Super Admin" has every grant and cannot be edited
 * or removed. Plain data and pure functions: used by the server checks and by the client menu.
 *
 * Adding a screen: give it a module here (MODULES + PATH_MODULES), then guard its actions with
 * `adminAction(schema, run, "<module>:<action>")`. Nothing else decides who sees what.
 */

export const ACTIONS = ["view", "create", "edit", "delete"] as const;
export type AccessAction = (typeof ACTIONS)[number];

export const MODULES = [
  { key: "overview", label: "Overview", hint: "Dashboard numbers", actions: ["view"] },
  { key: "market", label: "Market intelligence", hint: "Area prices and demand", actions: ["view"] },
  { key: "properties", label: "Properties", hint: "Selection and areas", actions: ["view", "create", "edit", "delete"] },
  { key: "listings", label: "Listings", hint: "Review queue and all listings", actions: ["view", "edit", "delete"] },
  { key: "outreach", label: "Outreach", hint: "Campaigns, replies, templates, contacts", actions: ["view", "create", "edit", "delete"] },
  { key: "leads", label: "Leads", hint: "Leads and lead reports", actions: ["view", "edit"] },
  { key: "customers", label: "Customers", hint: "Accounts, orders, payments", actions: ["view", "edit"] },
  { key: "crawlers", label: "Crawlers", hint: "Sources and schedules", actions: ["view", "edit"] },
  { key: "website", label: "Website", hint: "Homepage, pages, branding and contact", actions: ["view", "create", "edit", "delete"] },
  { key: "settings", label: "Settings", hint: "General, packages, API keys, health, activity", actions: ["view", "edit"] },
  { key: "team", label: "Team and roles", hint: "Members, roles and access rights", actions: ["view", "create", "edit", "delete"] },
] as const satisfies readonly { key: string; label: string; hint: string; actions: readonly AccessAction[] }[];

export type AccessModule = (typeof MODULES)[number]["key"];
export type AdminPermission = `${AccessModule}:${AccessAction}`;

/** Every grant that exists (module x the actions that module has). */
export const ALL_PERMISSIONS: readonly AdminPermission[] = MODULES.flatMap((m) => m.actions.map((a) => `${m.key}:${a}` as AdminPermission));

const VALID = new Set<string>(ALL_PERMISSIONS);
export const isPermission = (p: string): p is AdminPermission => VALID.has(p);

/** A member's grants: "all" for Super Admin, else the set from their role. */
export type Grants = "all" | ReadonlySet<string>;

export function grantsOf(role: { system: boolean; permissions: readonly string[] } | null | undefined): Grants {
  if (!role) return new Set();
  return role.system ? "all" : new Set(role.permissions.filter(isPermission));
}

export function allows(grants: Grants, permission: AdminPermission): boolean {
  return grants === "all" || grants.has(permission);
}

/**
 * A role's grants as saved: unknown ones dropped, and "view" added wherever any other action of
 * the module is granted (editing a screen you cannot open makes no sense).
 */
export function normalizeGrants(input: readonly string[]): AdminPermission[] {
  const out = new Set(input.filter(isPermission));
  for (const p of [...out]) out.add(`${p.split(":")[0]}:view` as AdminPermission);
  return ALL_PERMISSIONS.filter((p) => out.has(p));
}

/** Longest prefix wins, so /admin/settings/team is "team" while /admin/settings is "settings". */
const PATH_MODULES: [string, AccessModule][] = [
  ["/admin/settings/team", "team"],
  ["/admin/settings/roles", "team"],
  ["/admin/settings", "settings"],
  ["/admin/website", "website"],
  ["/admin/market", "market"],
  ["/admin/properties", "properties"],
  ["/admin/listings", "listings"],
  ["/admin/outreach", "outreach"],
  ["/admin/leads", "leads"],
  ["/admin/customers", "customers"],
  ["/admin/crawlers", "crawlers"],
];

export function moduleForPath(path: string): AccessModule {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/admin";
  let best: [string, AccessModule] | null = null;
  for (const entry of PATH_MODULES) {
    if ((clean === entry[0] || clean.startsWith(entry[0] + "/")) && (!best || entry[0].length > best[0].length)) best = entry;
  }
  return best ? best[1] : "overview";
}

/** List screens (export, archive) by resource key. */
export const RESOURCE_MODULES: Record<string, AccessModule> = {
  selection: "properties",
  areas: "properties",
  review: "listings",
  listings: "listings",
  team: "team",
  roles: "team",
  pages: "website",
};

export function moduleForResource(resource: string): AccessModule | null {
  return Object.hasOwn(RESOURCE_MODULES, resource) ? RESOURCE_MODULES[resource] : null;
}

/** The old fixed admin permissions used by the JSON API, in terms of modules. */
export const API_PERMISSION_MODULES: Record<string, AdminPermission> = {
  "admin:access": "overview:view",
  "listing:read:any": "listings:view",
  "listing:review": "listings:edit",
  "user:read:any": "customers:view",
  "user:update:any": "customers:edit",
  "user:suspend": "customers:edit",
  "session:revoke:any": "team:edit",
  "payment:confirm": "customers:edit",
  "audit:read": "settings:view",
};

/** The first screen a member may open (the menu's first allowed item), for redirects. */
export function homeFor(grants: Grants, hrefs: readonly string[]): string | null {
  return hrefs.find((h) => allows(grants, `${moduleForPath(h)}:view`)) ?? null;
}

/**
 * A list screen's config with the buttons this member may use: no Add without create, no edit
 * drawer without edit, no archive without delete. Cosmetic only; every action checks again.
 */
export function configFor<C extends { addLabel?: string; canEdit?: boolean; canArchive?: boolean }>(config: C, grants: Grants, module: AccessModule): C {
  return {
    ...config,
    addLabel: allows(grants, `${module}:create` as AdminPermission) ? config.addLabel : undefined,
    canEdit: !!config.canEdit && allows(grants, `${module}:edit` as AdminPermission),
    canArchive: !!config.canArchive && allows(grants, `${module}:delete` as AdminPermission),
  };
}
