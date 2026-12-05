import Link from "next/link";
import { socialLinks } from "@/lib/site/content";
import { areaPages } from "@/server/modules/catalog/service";
import { siteContent } from "@/server/modules/site/service";
import { LogoMark } from "@/components/brand/Logo";

type Col = { title: string; links: { label: string; href: string }[] };

const SITE: Col = {
  title: "LEADS",
  links: [
    { label: "How it works", href: "/#how" },
    { label: "Pricing", href: "/#pricing" },
    { label: "For agencies", href: "/#agencies" },
    { label: "FAQ", href: "/#faq" },
    { label: "Log in", href: "/login" },
  ],
};
const AREAS_PER_CITY = 5;

/** One column per active city, linking its first areas (config.localities, never hardcoded). */
async function areaColumns(): Promise<{ cols: Col[]; cities: string[] }> {
  const areas = await areaPages().catch(() => []);
  const byCity = new Map<string, Col>();
  for (const a of areas) {
    const col = byCity.get(a.city) ?? { title: `Sell in ${a.cityName}`, links: [] };
    if (col.links.length < AREAS_PER_CITY) col.links.push({ label: `Sell in ${a.name}`, href: `/sell/${a.city}/${a.area}` });
    byCity.set(a.city, col);
  }
  return { cols: [...byCity.values()], cities: [...new Set(areas.map((a) => a.cityName))] };
}

export async function MarketingFooter() {
  // brand, contact, social links and footer pages come from Admin > Website
  const [{ cols, cities }, { branding, contact, footerPages }] = await Promise.all([areaColumns(), siteContent()]);
  const social = socialLinks(contact);
  const reach: { label: string; href?: string }[] = [
    contact.phone && { label: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, "")}` },
    contact.whatsapp && { label: `WhatsApp ${contact.whatsapp}`, href: `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}` },
    contact.email && { label: contact.email, href: `mailto:${contact.email}` },
    contact.address && { label: contact.address },
    contact.hours && { label: contact.hours },
  ].filter((x): x is { label: string; href?: string } => !!x);
  return (
    <footer style={{ borderTop: "1px solid var(--line)", padding: "clamp(48px,6vw,72px) 0 32px" }}>
      <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 32 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {branding.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- admin-set logo from any https host
                <img src={branding.logoUrl} alt={branding.siteName} height={34} style={{ height: 34, width: "auto" }} />
              ) : (
                <>
                  <LogoMark size={34} />
                  <span style={{ fontWeight: 800, fontSize: 21, letterSpacing: "-.05em" }}>{branding.siteName.toLowerCase()}</span>
                </>
              )}
            </span>
            <p style={{ margin: 0, fontSize: 14.5, color: "var(--ink-3)", maxWidth: 260 }}>
              {branding.tagline || (cities.length ? `Buyers for your property in ${cities.join(" and ")}.` : "Buyers for your property.")}
            </p>
            {reach.length > 0 && (
              <address style={{ display: "flex", flexDirection: "column", gap: 6, fontStyle: "normal", fontSize: 14, color: "var(--ink-3)" }}>
                {reach.map((r) => (r.href ? <a key={r.label} href={r.href} style={{ color: "inherit" }}>{r.label}</a> : <span key={r.label}>{r.label}</span>))}
              </address>
            )}
          </div>
          {[SITE, ...cols].map((c) => (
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
          <span>{branding.copyright}</span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
            {footerPages.map((pg) => (
              <Link key={pg.slug} href={`/${pg.slug}`} style={{ color: "inherit", textDecoration: "none" }}>
                {pg.title}
              </Link>
            ))}
            {social.map((sl) => (
              <a key={sl.label} href={sl.href} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
                {sl.label}
              </a>
            ))}
          </span>
        </div>
      </div>
    </footer>
  );
}
