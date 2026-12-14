import type { IconName } from "@/components/ui/icons";
import { navFor } from "@/features/admin/shell/nav";
import { can, parsePermission, type Grants, type PanelKind, type Permission } from "@/lib/access/modules";

/** The customer menu (owners, agents, agencies). `perm` is also what the page itself asks for. */
export type CustomerNavItem = { key: string; label: string; href: string; icon: IconName; perm: Permission; match: string[]; badge?: "leads" | "unread" };

export const CUSTOMER_NAV: CustomerNavItem[] = [
  { key: "overview", label: "Overview", href: "/dashboard", icon: "dash", perm: "overview:view", match: ["/dashboard"] },
  { key: "leads", label: "Leads", href: "/leads", icon: "inbox", perm: "leads:view", match: ["/leads"], badge: "leads" },
  { key: "listings", label: "Listings", href: "/listings", icon: "home", perm: "listings:view", match: ["/listings"] },
  { key: "visits", label: "Visits", href: "/visits", icon: "cal", perm: "listings:view", match: ["/visits"] },
  { key: "packages", label: "Packages", href: "/packages", icon: "box", perm: "packages:view", match: ["/packages", "/checkout"] },
  { key: "notifications", label: "Notifications", href: "/notifications", icon: "bell", perm: "notifications:view", match: ["/notifications"], badge: "unread" },
  { key: "settings", label: "Settings", href: "/settings", icon: "gear", perm: "profile:view", match: ["/settings"] },
];

export const mayDo = (grants: Grants, p: Permission) => can(grants, ...parsePermission(p));

/** Their own screens, then one link to the admin screens an admin opened for them (DR-53). */
export function customerNav(grants: Grants, kind: PanelKind): CustomerNavItem[] {
  const own = CUSTOMER_NAV.filter((i) => mayDo(grants, i.perm));
  const admin = navFor(grants, kind)[0]?.items[0];
  return admin ? [...own, { key: "admin", label: "Admin", href: admin.href, icon: "shield", perm: admin.perm, match: ["/admin"] }] : own;
}
