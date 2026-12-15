import Link from "next/link";
import { areaPages } from "@/server/modules/catalog/service";
import { LogoMark } from "@/components/brand/Logo";
import { fill } from "@/lib/site-content/fields";
import { siteUrl } from "@/lib/sites";
import { siteContentOr } from "@/server/modules/site/content";

type Col = { title: string; links: { label: string; href: string }[] };

const AREAS_PER_CITY = 5;

/** One column per active city, linking its first areas (config.localities, never hardcoded). */
async function areaColumns(): Promise<{ cols: Col[]; cities: string[] }> {
  const areas = await areaPages().catch(() => []);
  const byCity = new Map<string, Col>();
  for (const a of areas) {
    const col = byCity.get(a.city) ?? { title: `Sell in ${a.cityName}`, links: [] };
    if (col.links.length < AREAS_PER_CITY) col.links.push({ label: `Sell in ${a.name}`, href: `/${a.city}/${a.area}` });
    byCity.set(a.city, col);
  }
  return { cols: [...byCity.values()], cities: [...new Set(areas.map((a) => a.cityName))] };
}

export async function MarketingFooter() {
  const [{ cols, cities }, { header, footer }] = await Promise.all([areaColumns(), siteContentOr("sell")]);
  const site: Col = {
    title: "LEADS",
    links: [
      { label: header.how, href: "/#how" },
      { label: header.pricing, href: "/#pricing" },
      { label: header.agencies, href: "/#agencies" },
      { label: header.faq, href: "/#faq" },
      { label: header.login, href: siteUrl("panel", "/login") },
    ],
  };
  return (
    <footer style={{ borderTop: "1px solid var(--line)", padding: "clamp(48px,6vw,72px) 0 32px" }}>
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 32 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <LogoMark size={34} />
              <span style={{ fontWeight: 800, fontSize: 21, letterSpacing: "-.05em" }}>leads</span>
            </span>
            <p style={{ margin: 0, fontSize: 14.5, color: "var(--ink-3)", maxWidth: 260 }}>{fill(footer.text, { cities: cities.join(" and ") || "Pakistan" })}</p>
          </div>
          {[site, ...cols].map((c) => (
            <nav key={c.title} aria-label={c.title} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={{ fontWeight: 800, fontSize: 14 }}>{c.title}</span>
              {c.links.map((l) => (
                <Link key={l.href} href={l.href} style={{ fontSize: 14.5, color: "var(--ink-3)", textDecoration: "none" }}>
                  {l.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, paddingTop: 24, borderTop: "1px solid var(--line)", fontSize: 13.5, color: "var(--ink-3)" }}>
          <span>{fill(footer.copyright, { year: new Date().getFullYear() })}</span>
          <span style={{ display: "flex", gap: 18 }}>
            <a href={siteUrl("buyer", "/terms")} style={{ color: "inherit" }}>Terms</a>
            <a href={siteUrl("buyer", "/privacy")} style={{ color: "inherit" }}>Privacy</a>
          </span>
        </div>
      </div>
    </footer>
  );
}
