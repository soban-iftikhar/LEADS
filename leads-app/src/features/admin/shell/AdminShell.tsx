"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { cx } from "@/components/ui/cx";
import { logout } from "@/lib/api";
import { useOnline } from "@/lib/hooks/useOnline";
import { usePageTransition } from "@/lib/hooks/usePageTransition";
import { useRailCollapsed } from "@/lib/hooks/useRailCollapsed";
import { ADMIN_RAIL_STORAGE_KEY } from "@/lib/theme";
import { AdminHeader } from "./AdminHeader";
import { AdminRail } from "./AdminRail";
import type { AdminBadges, NavGroup } from "./nav";

const COUNT_SELECTOR = ".kpi .v, .ms b, .ny b";

type Props = { admin: { name: string; initials: string; role: string }; badges: AdminBadges; nav: NavGroup[]; children: ReactNode };

/** Floating dark rail with sub-menus, slim header, page transition. */
export function AdminShell({ admin, badges, nav, children }: Props) {
  const router = useRouter();
  const { collapsed, toggle } = useRailCollapsed(ADMIN_RAIL_STORAGE_KEY);
  const { path, out, go, stage, onClickCapture } = usePageTransition({ countSelector: COUNT_SELECTOR, countMs: 900, leaveMs: 170 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [askLogout, setAskLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const online = useOnline();
  const waiting = badges.review + badges.replies + badges.reports + badges.approvals + badges.support;

  // the mobile drawer closes on every navigation and on Esc
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) {
    setMenuPath(path);
    setMenuOpen(false);
  }
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      router.replace("/admin/login");
    }
  };

  return (
    <div className={cx("shell", menuOpen && "mopen")} onClickCapture={onClickCapture}>
      <AdminRail path={path} badges={badges} nav={nav} admin={admin} collapsed={collapsed} onToggle={toggle} onLogout={() => setAskLogout(true)} loggingOut={loggingOut} />
      <div className="rscrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <div className="main">
        <AdminHeader path={path} waiting={waiting} onMenu={() => setMenuOpen(true)} go={go} />
        <main className="wrap">
          {!online && (
            <div className="offline" role="status">
              You&apos;re offline. This is the last data we had; changes are paused until you&apos;re back.
            </div>
          )}
          <div ref={stage} className={cx("stage", out && "out")}>
            <div className="pane" key={path}>
              {children}
            </div>
          </div>
        </main>
      </div>
      {askLogout && (
        <ConfirmDialog
          title="Log out?"
          text="You'll need your password and authenticator code to come back."
          confirmLabel="Log out"
          busy={loggingOut}
          onConfirm={onLogout}
          onCancel={() => setAskLogout(false)}
        />
      )}
    </div>
  );
}
