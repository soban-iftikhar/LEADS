import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoAccess } from "@/components/site/NoAccess";
import { ToastProvider } from "@/components/ui/Toast";
import { GharChat } from "@/features/admin/assistant/GharChat";
import { AdminShell } from "@/features/admin/shell/AdminShell";
import { navFor } from "@/features/admin/shell/nav";
import { getAdminBadges } from "@/features/admin/shell/queries";
import { KIND_LABEL } from "@/lib/access/modules";
import { actorOf } from "@/server/access";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: { default: "Admin | LEADS", template: "%s · Admin | LEADS" }, robots: { index: false, follow: false } };

// Staff console shell. The menu is built from this person's permissions (DR-47); every page and
// server action still checks its own permission, because this layout doesn't re-run on navigation.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const { admin, auth } = await requireAdmin(h.get("x-leads-path") ?? "/admin");
  const actor = await actorOf(auth);
  const nav = navFor(actor.grants, actor.kind);
  if (nav.length === 0) return <NoAccess />;
  const badges = await getAdminBadges();
  return (
    <div className="adm">
      <ToastProvider duration={4500}>
        <AdminShell admin={{ name: admin.name, initials: admin.initials, role: actor.isSuperAdmin ? "Super admin" : KIND_LABEL[actor.kind], loginPath: actor.kind === "STAFF" ? "/admin/login" : "/login" }} badges={badges} nav={nav}>
          {children}
        </AdminShell>
        {actor.kind === "STAFF" && actor.grants.overview?.includes("view") && <GharChat />}
      </ToastProvider>
    </div>
  );
}
