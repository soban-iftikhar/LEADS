"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogoMark } from "@/components/brand/Logo";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { logout } from "@/lib/api";
import { customerNav, mayDo, type CustomerNavItem } from "@/lib/customer-nav";
import { CUSTOMER_KIND } from "@/lib/labels";
import { usePageTransition } from "@/lib/hooks/usePageTransition";
import { useRailCollapsed } from "@/lib/hooks/useRailCollapsed";
import { RAIL_STORAGE_KEY } from "@/lib/theme";
import type { Me } from "@/types/api";
import { useBadges } from "./badges";
import { Ghar } from "@/components/brand/Ghar";
import { LampToggle } from "@/components/brand/LampToggle";

const isOn = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(m + "/"));

/** Breadcrumb title per route (prototype). Pages can override it, e.g. "Lead · Bilal Ahmed". */
function titleFor(path: string): string {
  if (path === "/dashboard") return "Overview";
  if (path === "/leads") return "Leads";
  if (path.startsWith("/leads/")) return "Lead";
  if (path === "/listings") return "Listings";
  if (path === "/listings/new") return "Add listing";
  if (/^\/listings\/[^/]+\/edit$/.test(path)) return "Edit listing";
  if (path.startsWith("/listings/")) return "Listing status";
  if (path === "/visits") return "Visits";
  if (path === "/packages") return "Packages";
  if (path === "/packages/buy") return "Buy leads";
  if (/^\/checkout\/[^/]+\/return$/.test(path)) return "Payment result";
  if (path.startsWith("/checkout/")) return "Payment";
  if (path === "/notifications") return "Notifications";
  if (path === "/settings") return "Settings";
  return "";
}

/**
 * Key for the page wrapper: a new key replays the enter animation. The add-listing form moves its
 * own address from /listings/new to /listings/<id>/edit while you type; that must not remount it.
 */
const paneKey = (path: string) => (path === "/listings/new" || /^\/listings\/[^/]+\/edit$/.test(path) ? "listing-form" : path);

// ---------------------------------------------------------------- crumb override

const CrumbCtx = createContext<(t: string | null) => void>(() => {});

/** Lets a page name itself in the header breadcrumb ("Lead · Bilal Ahmed"). */
export function SetCrumb({ title }: { title: string }) {
  const set = useContext(CrumbCtx);
  useEffect(() => {
    set(title);
    return () => set(null);
  }, [title, set]);
  return null;
}

// ---------------------------------------------------------------- the shell

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  };
  const { newLeads, unread } = useBadges();
  const { collapsed, setCollapsed, toggle } = useRailCollapsed(RAIL_STORAGE_KEY);
  const { out, go, onClickCapture } = usePageTransition();
  const [crumb, setCrumb] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);

  // only what this person may open (DR-47); phones show the first four and an Account tab
  const rail = customerNav(me.grants, me.user.kind);
  const tabs = [...rail.filter((r) => ["overview", "leads", "listings", "visits"].includes(r.key)), { key: "account", label: "Account", href: "/settings", icon: "user" as const, match: ["/settings", "/notifications", "/packages", "/checkout"] }];
  const idx = Math.max(0, rail.findIndex((r) => isOn(path, r.match)));
  const activeKnown = rail.some((r) => isOn(path, r.match));
  const accountName = me.customer.displayName;
  const kind = CUSTOMER_KIND[me.customer.kind];
  const badge = (b?: CustomerNavItem["badge"]) => (b === "leads" ? newLeads : b === "unread" ? unread : 0);

  // keyboard: [ toggles the rail, 1-9 jump to sections, / focuses search (not while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "[") {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      const n = Number.parseInt(e.key, 10);
      const to = rail[n - 1];
      if (to && document.querySelector(".modal") === null) go(to.href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, toggle, rail]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = search.current?.value.trim() ?? "";
    go(q ? `/leads?q=${encodeURIComponent(q)}` : "/leads");
  };

  return (
    <CrumbCtx.Provider value={setCrumb}>
      <div className="shell" onClickCapture={onClickCapture}>
        <aside className="rail" aria-label="Main menu">
          <Link href="/dashboard" className="rb" aria-label="LEADS home">
            <LogoMark size={38} />
            <span className="lbl2">leads</span>
          </Link>
          <nav className="rnav" aria-label="Sections">
            {activeKnown && <span className="ind" aria-hidden="true" style={{ transform: `translateY(${idx * 50}px)` }} />}
            {rail.map((r, i) => {
              const on = activeKnown && i === idx;
              const n = badge(r.badge);
              return (
                <Link key={r.key} href={r.href} className={`ri ${on ? "on" : ""}`} aria-current={on ? "page" : undefined} aria-label={n > 0 ? `${r.label}, ${n} new` : r.label}>
                  <Icon name={r.icon} size={21} />
                  <span className={`pip ${n > 0 ? "has" : ""}`} />
                  <span className="lbl2">{r.label}</span>
                  {n > 0 && <span className="bdg lbl2">{n}</span>}
                  <span className="tip" aria-hidden="true">
                    {r.label}
                    {n > 0 && <b>{n}</b>}
                  </span>
                </Link>
              );
            })}
          </nav>
          {activeKnown && <span className="notch" aria-hidden="true" style={{ transform: `translateY(${70 + idx * 50}px)` }} />}
          {mayDo(me.grants, "listings:create") && <div className="rsep" />}
          {mayDo(me.grants, "listings:create") && (
          <Link href="/listings/new" className="radd" aria-label="Add listing">
            <Icon name="plus" size={21} />
            <span className="lbl2">Add listing</span>
            <span className="tip" aria-hidden="true">
              Add listing
            </span>
          </Link>
          )}
          <div className="rfoot">
            <button type="button" className="ri rcol" aria-label={collapsed ? "Expand menu" : "Collapse menu"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
              <Icon name="chev" size={21} />
              <span className="lbl2">Collapse</span>
              <span className="tip" aria-hidden="true">
                Expand
              </span>
            </button>
            <div className="rme-row">
              <Link href="/settings" className="rme" aria-label={`Account: ${accountName}, ${kind}`}>
                <span className="avatar">{me.customer.initials}</span>
                <span className="lbl2">
                  <b>{accountName}</b>
                  <small>{kind}</small>
                </span>
                <span className="tip" aria-hidden="true">
                  {accountName} · {kind}
                </span>
              </Link>
              <button type="button" className="rout" aria-label="Log out" disabled={loggingOut} onClick={onLogout}>
                <Icon name="out" size={19} />
                <span className="tip" aria-hidden="true">
                  Log out
                </span>
              </button>
            </div>
          </div>
        </aside>

        <div style={{ minWidth: 0 }}>
          <header className="top2">
            <div className="crumbs">
              <small>{accountName}</small>
              <span className="cr">
                <span key={crumb ?? titleFor(path)}>{crumb ?? titleFor(path)}</span>
              </span>
            </div>
            {mayDo(me.grants, "leads:view") && (
            <form role="search" className="srch-f" onSubmit={onSearch}>
              <label className="srch">
                <Icon name="search" size={17} />
                <input ref={search} type="search" placeholder="Search leads, phone, area" aria-label="Search leads" />
                <kbd aria-hidden="true">/</kbd>
              </label>
            </form>
            )}
            <Link href="/notifications" className="ibtn" aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}>
              <Icon name="bell" size={19} />
              {unread > 0 && <span className="dot" />}
            </Link>
            <LampToggle />
          </header>
          <main className="content2">
            <div className={`stage2 ${out ? "out" : ""}`}>
              <div className="pane" key={paneKey(path)}>
                {!me.user.phoneVerified && (
                  <div className="note" role="status" style={{ marginBottom: 20 }}>
                    <Icon name="whatsapp" size={19} />
                    <span className="note-b">
                      Verify your WhatsApp number to add a listing, buy leads or make changes. Leads are sent to this number.{" "}
                      <Link href={`/verify-phone?next=${encodeURIComponent(path)}`} className="lnk">
                        Verify now
                      </Link>
                    </span>
                  </div>
                )}
                {children}
              </div>
            </div>
          </main>
        </div>

        <nav className="tabsm" aria-label="Main">
          {tabs.map((t) => {
            const on = isOn(path, t.match);
            return (
              <Link key={t.key} href={t.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
                <Icon name={t.icon} size={22} />
                {t.label}
              </Link>
            );
          })}
        </nav>
        <Ghar area="app" />
      </div>
    </CrumbCtx.Provider>
  );
}
