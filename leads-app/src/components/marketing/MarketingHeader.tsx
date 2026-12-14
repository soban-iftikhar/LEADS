import Link from "next/link";
import { LampToggle } from "@/components/brand/LampToggle";
import { LogoMark } from "@/components/brand/Logo";
import { siteUrl } from "@/lib/sites";
import { siteContentOr } from "@/server/modules/site/content";

/**
 * Seller-site header: section links, lamp, Log in and the primary CTA. Both go to the panel; the
 * panel cookie is host-only, so this site never knows whether someone is signed in (DR-46).
 */
export async function MarketingHeader({ home = true }: { home?: boolean }) {
  const { header: text } = await siteContentOr("sell");
  const a = (hash: string) => (home ? hash : `/${hash}`);
  return (
    <header style={{ position: "sticky", top: 0, zIndex: 50, background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
      <div className="wrap" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, minHeight: 76 }}>
        <Link href="/" className="logo-a" aria-label="LEADS home" style={{ display: "flex", alignItems: "center", gap: 11, textDecoration: "none", color: "var(--ink)" }}>
          <LogoMark ping />
          <span className="logo-t" style={{ fontWeight: 800, fontSize: 25, letterSpacing: "-.05em" }}>leads</span>
        </Link>
        <nav aria-label="Main" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div className="links" style={{ gap: 2, marginRight: 8 }}>
            <a href={a("#how")} className="nl">{text.how}</a>
            <a href={a("#pricing")} className="nl">{text.pricing}</a>
            <a href={a("#agencies")} className="nl">{text.agencies}</a>
            <a href={a("#faq")} className="nl">{text.faq}</a>
          </div>
          <LampToggle />
          <a href={siteUrl("panel", "/login")} className="nl">{text.login}</a>
          <a href={siteUrl("panel", "/signup")} className="btn b-m b-sm np">
            {text.button}
          </a>
        </nav>
      </div>
    </header>
  );
}
