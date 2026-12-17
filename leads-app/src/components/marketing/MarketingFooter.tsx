import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { fill } from "@/lib/site-content/fields";
import { siteUrl } from "@/lib/sites";
import { areaPages } from "@/server/modules/catalog/service";
import { setting } from "@/server/modules/settings/service";
import { siteContentOr } from "@/server/modules/site/content";

type Col = { title: string; links: { label: string; href: string }[] };

const AREAS_PER_CITY = 5;
const SOCIAL: Record<string, IconName> = { Facebook: "facebook", Instagram: "instagram", LinkedIn: "linkedin", TikTok: "tiktok", X: "xlogo", YouTube: "youtube" };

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

/**
 * Seller site footer: the same layout as the buyer site's (brand on the left, link columns side by
 * side, then copyright and legal links), in the seller site's colours.
 */
export async function MarketingFooter() {
  const [{ cols, cities }, { header, footer }, social] = await Promise.all([areaColumns(), siteContentOr("sell"), setting("site.social").catch(() => [])]);
  const buyer = (path: string) => siteUrl("buyer", path);
  const columns: Col[] = [
    {
      title: "Sell with LEADS",
      links: [
        { label: header.how, href: "/#how" },
        { label: header.pricing, href: "/#pricing" },
        { label: header.agencies, href: "/#agencies" },
        { label: header.faq, href: "/#faq" },
        { label: header.login, href: siteUrl("panel", "/login") },
      ],
    },
    ...cols,
    {
      title: "Buy property",
      links: [
        { label: "Browse properties", href: buyer("/") },
        { label: "Saved homes", href: buyer("/saved") },
        { label: "Blog", href: buyer("/blog") },
      ],
    },
    {
      title: "Company",
      links: [
        { label: "About us", href: buyer("/about") },
        { label: "Contact us", href: buyer("/contact") },
        { label: "File a complaint", href: buyer("/contact?tab=complaint") },
      ],
    },
  ];
  const links = social.filter((s) => s.href);
  return (
    <footer className="mfoot">
      <div className="wrap">
        <div className="main">
          <div className="brand">
            <span className="logo">
              <LogoMark size={34} />
              <span>leads</span>
            </span>
            <p>{fill(footer.text, { cities: cities.join(" and ") || "Pakistan" })}</p>
            {links.length > 0 && (
              <nav className="social" aria-label="LEADS on social media">
                {links.map((s) => (
                  <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`LEADS on ${s.name}`} data-net={s.name.toLowerCase()}>
                    <Icon name={SOCIAL[s.name] ?? "globe"} size={18} />
                  </a>
                ))}
              </nav>
            )}
          </div>
          <div className="cols">
            {columns.map((c) => (
              <nav key={c.title} aria-label={c.title} className="col">
                <b>{c.title}</b>
                {c.links.map((l) =>
                  l.href.startsWith("/") ? (
                    <Link key={l.href} href={l.href}>
                      {l.label}
                    </Link>
                  ) : (
                    <a key={l.href} href={l.href}>
                      {l.label}
                    </a>
                  ),
                )}
              </nav>
            ))}
          </div>
        </div>
        <div className="bottom">
          <span>{fill(footer.copyright, { year: new Date().getFullYear() })}</span>
          <nav aria-label="Legal">
            <a href={buyer("/privacy")}>Privacy policy</a>
            <a href={buyer("/terms")}>Terms and conditions</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
