import type { IconName } from "@/components/ui/icons";
import { canInConsole, type Grants, type PanelKind, type Permission } from "@/lib/access/modules";

/** Counters shown on sub-menu items, from one query (getAdminBadges). */
export type BadgeKey = "review" | "replies" | "queue" | "reports" | "approvals" | "support";
export type AdminBadges = Record<BadgeKey, number>;

/** `perm`: what the page checks first (requireStaffPage), so the menu never shows a screen that bounces (DR-47). */
export type NavItem = { href: string; perm: Permission; label: string; badge?: BadgeKey };
export type NavGroup = { label: string; icon: IconName; items: NavItem[] };

export const ADMIN_NAV: NavGroup[] = [
  { label: "Dashboards", icon: "tiles", items: [{ href: "/admin", perm: "overview:view", label: "Overview" }, { href: "/admin/market", perm: "market:view", label: "Market intelligence" }] },
  {
    label: "Users",
    icon: "users",
    items: [
      { href: "/admin/users", perm: "users:view", label: "Users", badge: "approvals" },
      { href: "/admin/settings/activity", perm: "audit:view", label: "Activity log" },
    ],
  },
  { label: "Properties", icon: "plot", items: [{ href: "/admin/properties/selection", perm: "selection:view", label: "Selection" }, { href: "/admin/properties/duplicates", perm: "selection:view", label: "Duplicates" }, { href: "/admin/properties/areas", perm: "settings:view", label: "Areas" }] },
  { label: "Listings", icon: "house", items: [{ href: "/admin/listings/review", perm: "listings:viewAll", label: "Review queue", badge: "review" }, { href: "/admin/listings", perm: "listings:viewAll", label: "All listings" }] },
  {
    label: "Outreach",
    icon: "send",
    items: [
      { href: "/admin/outreach/campaigns", perm: "campaigns:view", label: "Campaigns" },
      { href: "/admin/outreach/queue", perm: "sendQueue:view", label: "Send queue", badge: "queue" },
      { href: "/admin/outreach/replies", perm: "replies:view", label: "Replies", badge: "replies" },
      { href: "/admin/outreach/templates", perm: "campaigns:view", label: "Templates" },
      { href: "/admin/outreach/contacts", perm: "prospects:view", label: "Contacts" },
    ],
  },
  { label: "Leads", icon: "tray", items: [{ href: "/admin/leads", perm: "leads:viewAll", label: "All leads" }, { href: "/admin/leads/reports", perm: "reports:viewAll", label: "Reports", badge: "reports" }] },
  {
    label: "Buyers",
    icon: "people",
    items: [
      { href: "/admin/buyers", perm: "buyers:view", label: "Buyers" },
      { href: "/admin/buyers/visits", perm: "buyers:view", label: "Visits" },
      { href: "/admin/buyers/messages", perm: "buyers:view", label: "Messages", badge: "support" },
    ],
  },
  {
    label: "Customers",
    icon: "cash",
    items: [
      { href: "/admin/customers/orders", perm: "packages:viewAll", label: "Orders" },
      { href: "/admin/customers/payments", perm: "packages:viewAll", label: "Payments" },
    ],
  },
  { label: "Blog", icon: "pen", items: [{ href: "/admin/blog", perm: "blog:view", label: "All blogs" }] },
  { label: "Crawlers", icon: "globe", items: [{ href: "/admin/crawlers/sources", perm: "crawl:view", label: "Sources" }, { href: "/admin/crawlers/schedules", perm: "crawl:view", label: "Schedules" }] },
  {
    label: "Website",
    icon: "doc",
    items: [
      { href: "/admin/website/buyer", perm: "website:view", label: "Buyer site" },
      { href: "/admin/website/seller", perm: "website:view", label: "Seller site" },
      { href: "/admin/website/theme", perm: "website:view", label: "Theme" },
    ],
  },
  {
    label: "Settings",
    icon: "sliders",
    items: [
      { href: "/admin/settings", perm: "settings:view", label: "General" },
      { href: "/admin/settings/packages", perm: "settings:view", label: "Packages" },
      { href: "/admin/settings/keys", perm: "settings:view", label: "API keys" },
      { href: "/admin/settings/health", perm: "settings:view", label: "Site health" },
    ],
  },
];

/** The menu as one person sees it: only items they may view, and no empty groups. */
export function navFor(grants: Grants, kind: PanelKind = "STAFF"): NavGroup[] {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => canInConsole(kind, grants, i.perm)) })).filter((g) => g.items.length > 0);
}

/** Where a person lands in the console: the first screen they may open, or null for none. */
export const homeFor = (grants: Grants, kind?: PanelKind): string | null => navFor(grants, kind)[0]?.items[0]?.href ?? null;

/**
 * The menu item a path belongs to: the longest href that is the path itself or a parent of it,
 * so /admin/listings/review wins over /admin/listings, and /admin only matches itself.
 */
export function activeItem(path: string): { group: number; item: NavItem } | null {
  let best: { group: number; item: NavItem } | null = null;
  ADMIN_NAV.forEach((g, gi) =>
    g.items.forEach((item) => {
      const hit = path === item.href || (item.href !== "/admin" && path.startsWith(item.href + "/"));
      if (hit && (!best || item.href.length > best.item.href.length)) best = { group: gi, item };
    }),
  );
  return best;
}

/** Header breadcrumb: group small, page bold. */
export function crumbFor(path: string): { group: string; page: string } {
  const a = activeItem(path);
  return a ? { group: ADMIN_NAV[a.group].label, page: a.item.label } : { group: "Admin", page: "" };
}
