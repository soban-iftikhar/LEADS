import type { IconName } from "@/components/ui/icons";

/**
 * Panel access rights (DR-47): the one list of modules and actions. The nav, the server guards,
 * the permissions modal and the seed all read from here; no module name is written anywhere else.
 *
 * Like the TurkRealtors panel, grants are per user: a module switch, then the actions inside it.
 * `viewAll` is the scope: without it a user only ever sees rows they own (`ownable` modules).
 * Plain data and pure helpers, safe to import on the client.
 */

export const ACTIONS = ["view", "viewAll", "create", "update", "delete", "approve", "publish", "run", "send", "export", "managePermissions"] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<Action, string> = {
  view: "View",
  viewAll: "View all",
  create: "Create",
  update: "Edit",
  delete: "Delete",
  approve: "Approve",
  publish: "Publish",
  run: "Run",
  send: "Send",
  export: "Export",
  managePermissions: "Manage permissions",
};

export const GROUPS = ["Home", "Intelligence", "Listings", "Leads", "Outreach", "Buyers", "Website", "System", "Me"] as const;
export type Group = (typeof GROUPS)[number];

type ModuleDef = {
  label: string;
  group: Group;
  icon: IconName;
  /** Where the module's screen lives in the panel. */
  href: string;
  actions: readonly Action[];
  /**
   * Rows belong to a customer (listings, leads, orders…): without `viewAll` a person only works
   * with their own, in their own panel.
   */
  ownable: boolean;
  /** One line under the module name in the permissions modal. */
  hint: string;
};

export const MODULES = {
  overview: { label: "Overview", group: "Home", icon: "tiles", href: "/dashboard", actions: ["view"], ownable: true, hint: "Home dashboard" },
  users: { label: "Users", group: "System", icon: "users", href: "/admin/users", actions: ["view", "create", "update", "delete", "approve", "managePermissions", "export"], ownable: false, hint: "Accounts, approvals and permissions" },
  market: { label: "Market intelligence", group: "Intelligence", icon: "trend", href: "/admin/market", actions: ["view", "export"], ownable: false, hint: "Prices, demand and hot areas" },
  properties: { label: "Scraped properties", group: "Intelligence", icon: "map", href: "/admin/properties", actions: ["view", "export"], ownable: false, hint: "Data from the portals" },
  selection: { label: "Property selection", group: "Intelligence", icon: "plot", href: "/admin/properties/selection", actions: ["view", "create", "update", "delete"], ownable: false, hint: "Pick properties for outreach" },
  listings: { label: "Listings", group: "Listings", icon: "house", href: "/listings", actions: ["view", "viewAll", "create", "update", "delete", "approve", "export"], ownable: true, hint: "Listings and the review queue" },
  packages: { label: "Packages", group: "Leads", icon: "box", href: "/packages", actions: ["view", "viewAll", "create", "update", "delete", "export"], ownable: true, hint: "Packages, orders and payments" },
  leads: { label: "Leads", group: "Leads", icon: "tray", href: "/leads", actions: ["view", "viewAll", "create", "update", "delete", "export"], ownable: true, hint: "Lead inbox" },
  reports: { label: "Bad-lead reports", group: "Leads", icon: "flag", href: "/admin/leads/reports", actions: ["view", "viewAll", "create", "approve"], ownable: true, hint: "Reports and cashback" },
  prospects: { label: "Prospects", group: "Outreach", icon: "users", href: "/admin/outreach/contacts", actions: ["view", "create", "update", "delete", "export"], ownable: false, hint: "People we reach out to" },
  campaigns: { label: "Campaigns", group: "Outreach", icon: "send", href: "/admin/outreach/campaigns", actions: ["view", "create", "update", "delete", "run"], ownable: false, hint: "Campaigns and templates" },
  sendQueue: { label: "Send queue", group: "Outreach", icon: "msg", href: "/admin/outreach/queue", actions: ["view", "send"], ownable: false, hint: "WhatsApp messages waiting to go" },
  replies: { label: "Replies", group: "Outreach", icon: "inbox", href: "/admin/outreach/replies", actions: ["view", "update"], ownable: false, hint: "Review replies" },
  buyers: { label: "Buyers", group: "Buyers", icon: "people", href: "/admin/buyers", actions: ["view", "create", "update", "delete", "export"], ownable: false, hint: "Buyer accounts, visits, complaints" },
  website: { label: "Website", group: "Website", icon: "doc", href: "/admin/website", actions: ["view", "update"], ownable: false, hint: "Buyer site, seller site and theme" },
  blog: { label: "Blog", group: "Website", icon: "pen", href: "/admin/blog", actions: ["view", "create", "update", "delete", "publish"], ownable: false, hint: "Guides and news on the buyer site" },
  settings: { label: "Settings", group: "System", icon: "sliders", href: "/admin/settings", actions: ["view", "update"], ownable: false, hint: "Cities, plans, WhatsApp, keys" },
  crawl: { label: "Crawlers", group: "System", icon: "globe", href: "/admin/crawlers/sources", actions: ["view", "update", "run"], ownable: false, hint: "Sources and schedules" },
  audit: { label: "Audit log", group: "System", icon: "shield", href: "/admin/settings/activity", actions: ["view", "export"], ownable: false, hint: "Who changed what" },
  notifications: { label: "Notifications", group: "Me", icon: "bell", href: "/notifications", actions: ["view"], ownable: true, hint: "Your notifications" },
  profile: { label: "Profile", group: "Me", icon: "user", href: "/settings", actions: ["view", "update"], ownable: true, hint: "Your details and password" },
} as const satisfies Record<string, ModuleDef>;

export type Module = keyof typeof MODULES;
export const MODULE_KEYS = Object.keys(MODULES) as Module[];

/** "leads:view", "listings:approve"… only pairs a module really has. */
export type Permission = { [M in Module]: `${M}:${(typeof MODULES)[M]["actions"][number]}` }[Module];

export const hasAction = (m: Module, a: Action): boolean => (MODULES[m].actions as readonly Action[]).includes(a);

/** A user's grants: module → the actions switched on. A module missing from the map is off. */
export type Grants = Partial<Record<Module, readonly Action[]>>;

/** Panel user types (DR-48). Buyers never reach the panel. */
export const PANEL_KINDS = ["STAFF", "OWNER", "AGENT", "AGENCY"] as const;
export type PanelKind = (typeof PANEL_KINDS)[number];
export const KIND_LABEL: Record<PanelKind, string> = { STAFF: "Staff", OWNER: "Owner", AGENT: "Agent", AGENCY: "Agency" };
export const isCustomerKind = (k: PanelKind): boolean => k !== "STAFF";

/** What owners, agents and agencies start with. An admin can switch on anything else per person (DR-53). */
const CUSTOMER_DEFAULTS: Grants = {
  overview: ["view"],
  listings: ["view", "create", "update"],
  packages: ["view", "create"],
  leads: ["view", "update", "export"],
  reports: ["view", "create"],
  notifications: ["view"],
  profile: ["view", "update"],
};

/** Staff start with every operational module; Users, Settings and Audit are switched on by an admin. */
const STAFF_DEFAULTS: Grants = Object.fromEntries(
  MODULE_KEYS.filter((m) => m !== "users" && m !== "settings" && m !== "audit").map((m) => [m, MODULES[m].actions]),
);

/** The grants a new account of `kind` starts with. Admins change them afterwards per user. */
export function defaultGrants(kind: PanelKind): Grants {
  return isCustomerKind(kind) ? CUSTOMER_DEFAULTS : STAFF_DEFAULTS;
}

/** Every grant there is: what the hidden super admin holds. */
export const ALL_GRANTS: Grants = Object.fromEntries(MODULE_KEYS.map((m) => [m, MODULES[m].actions]));

/**
 * Saved grants, cleaned: unknown modules and actions a module doesn't have are dropped, and `view`
 * is added wherever another action is on (you can't edit a screen you can't open).
 */
export function normalizeGrants(input: Readonly<Record<string, readonly string[]>>): Grants {
  const out: Grants = {};
  for (const m of MODULE_KEYS) {
    const raw = input[m] ?? [];
    const actions = MODULES[m].actions.filter((a) => a === "view" || raw.includes(a));
    if (MODULES[m].actions.some((a) => raw.includes(a))) out[m] = actions;
  }
  return out;
}

/**
 * What `before` becomes when someone holding `actor` saves `next`: only actions the actor holds
 * themselves can be switched on or off, the rest stay as they were. So nobody can hand out more
 * access than they have. The super admin holds everything, so nothing is left out for them.
 */
export function applyGrants(actor: Grants, before: Grants, next: Grants): Grants {
  const out: Grants = {};
  for (const m of MODULE_KEYS) {
    const actions = MODULES[m].actions.filter((a) => can(can(actor, m, a) ? next : before, m, a));
    if (actions.length) out[m] = actions;
  }
  return out;
}

/** Rows for `app.user_permissions` from a set of grants (account creation, permissions modal, seed). */
export function permissionRows(grants: Grants): { module: string; actions: string[] }[] {
  return Object.entries(grants).map(([module, actions]) => ({ module, actions: [...(actions ?? [])] }));
}

export function can(grants: Grants, module: Module, action: Action): boolean {
  return grants[module]?.includes(action) ?? false;
}

/** "own" when the user may only see their own rows in an ownable module, else "all". */
export function scopeOf(grants: Grants, module: Module): "own" | "all" {
  return MODULES[module].ownable && !can(grants, module, "viewAll") ? "own" : "all";
}

export function parsePermission(p: Permission): [Module, Action] {
  const [m, a] = p.split(":") as [Module, Action];
  return [m, a];
}

/** Housekeeping a customer may do before their WhatsApp number is verified. */
const BEFORE_PHONE: readonly Module[] = ["profile", "notifications"];

/**
 * Customers sign up with their email alone and look around; anything that creates or changes
 * something (a listing, a package, a lead) needs a verified WhatsApp number first (DR-56).
 */
export function needsPhoneFor(kind: PanelKind, phoneVerified: boolean, p: Permission): boolean {
  const [m, a] = parsePermission(p);
  return kind !== "STAFF" && !phoneVerified && !BEFORE_PHONE.includes(m) && !["view", "viewAll", "export"].includes(a);
}

/**
 * May this person use an admin screen or action that asks for `p`? Admin screens work on every
 * customer's rows, so in a module with owners `viewAll` is needed too: "edit listings" alone only
 * ever means your own. The console's own overview is for staff.
 */
export function canInConsole(kind: PanelKind, grants: Grants, p: Permission): boolean {
  const [m, a] = parsePermission(p);
  if (!can(grants, m, a)) return false;
  if (!MODULES[m].ownable) return true;
  return hasAction(m, "viewAll") ? can(grants, m, "viewAll") : kind === "STAFF";
}
