import type { Metadata } from "next";
import { headers } from "next/headers";
import { ToastProvider } from "@/components/ui/Toast";
import { NoAccess } from "@/features/admin/shell/NoAccess";
import { AdminShell } from "@/features/admin/shell/AdminShell";
import { ADMIN_NAV, navFor } from "@/features/admin/shell/nav";
import { getAdminBadges } from "@/features/admin/shell/queries";
import { allows, homeFor, moduleForPath } from "@/lib/admin/access";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: { default: "Admin | LEADS", template: "%s · Admin | LEADS" }, robots: { index: false, follow: false } };

// server: role check, then the screen right for this path, then the shell with only the menu
// items the member's role may open. Every server action checks its own right again.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const path = h.get("x-leads-path") ?? "/admin";
  const { admin, grants } = await requireAdmin(path);
  const badges = await getAdminBadges();
  const nav = navFor(grants);
  const allowed = allows(grants, `${moduleForPath(path)}:view`);
  const home = homeFor(grants, ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href)));
  return (
    <div className="adm">
      <ToastProvider duration={4500}>
        <AdminShell admin={{ name: admin.name, initials: admin.initials, role: admin.roleName }} badges={badges} nav={nav}>
          {allowed ? children : <NoAccess home={home} />}
        </AdminShell>
      </ToastProvider>
    </div>
  );
}
