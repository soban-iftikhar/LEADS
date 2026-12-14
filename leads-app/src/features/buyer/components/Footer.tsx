import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { siteUrl } from "@/lib/sites";
import { CATEGORIES, entryPath } from "../catalog";
import { searchHref } from "../query";
import type { FooterData, NavData } from "../types";
import { Logo } from "./Logo";

const SOCIAL_ICON: Record<string, IconName> = { Facebook: "facebook", Instagram: "instagram", LinkedIn: "linkedin", TikTok: "tiktok", X: "xlogo", YouTube: "youtube" };

/**
 * Footer (DESIGN_GUIDE 4.9): quick links per city in the same group order as the header, then the
 * company columns and social links. Every link is a real search URL, which also helps SEO.
 */
export function Footer({ data, nav }: { data: FooterData; nav: NavData }) {
  const first = data.cities[0]?.city.slug ?? "";
  return (
    <footer className="b-foot">
      <div className="b-wrap">
        <section className="quick" aria-labelledby="quick-title">
          <h2 id="quick-title">Browse property for sale</h2>
          <div className="b-qtabs">
            {data.cities.map(({ city }, i) => (
              <input key={city.id} type="radio" name="foot-city" id={`foot-${city.slug}`} defaultChecked={i === 0} aria-label={city.name} />
            ))}
            <div className="tabs" aria-hidden="true">
              {data.cities.map(({ city }) => (
                <label key={city.id} htmlFor={`foot-${city.slug}`}>
                  {city.name}
                </label>
              ))}
            </div>
            {data.cities.map(({ city, categories, areas }) => (
              <section key={city.id} className="b-qpanel" aria-label={`Property in ${city.name}`}>
                {categories.map((cat) => (
                  <div key={cat.slug} className="b-qcol">
                    <b>
                      <Link href={entryPath(city.slug, { type: cat.slug })}>{cat.label}</Link>
                    </b>
                    {cat.kinds.map((k) => (
                      <Link key={k.slug} href={entryPath(city.slug, { type: cat.slug, kind: k.slug })}>
                        <span>
                          {k.plural} for sale
                        </span>
                        <span className="n">{k.count}</span>
                      </Link>
                    ))}
                  </div>
                ))}
                {areas.length > 0 && (
                  <div className="b-qcol">
                    <b>Areas</b>
                    {areas.slice(0, 10).map((a) => (
                      <Link key={a.slug} href={searchHref(city.slug, { area: [a.slug] })}>
                        <span>Property in {a.name}</span>
                        <span className="n">{a.count}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        </section>

        <div className="main">
          <div className="brand">
            <Link href="/" className="b-logo" aria-label="LEADS home">
              <Logo />
              leads
            </Link>
            <p>Checked homes, plots and shops in {data.cities.map((c) => c.city.name).join(" and ")}. Free for buyers.</p>
            {data.social.length > 0 && (
              <nav className="b-social" aria-label="LEADS on social media">
                {data.social.map((s) => (
                  <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`LEADS on ${s.name}`}>
                    <Icon name={SOCIAL_ICON[s.name] ?? "globe"} size={18} />
                  </a>
                ))}
              </nav>
            )}
          </div>
          <div className="b-qcol">
            <b>Buy</b>
            {CATEGORIES.map((c) => (
              <Link key={c.slug} href={entryPath(first, { type: c.slug })}>
                {c.title}
              </Link>
            ))}
            <Link href={searchHref(first, { view: "map" })}>Map search</Link>
          </div>
          <div className="b-qcol">
            <b>Cities</b>
            {nav.cities.map((c) => (
              <Link key={c.id} href={`/?city=${c.slug}`}>
                Property in {c.name}
              </Link>
            ))}
          </div>
          <div className="b-qcol">
            <b>Sell</b>
            <Link href={siteUrl("sell")}>List your property</Link>
            <Link href={siteUrl("panel", "/signup?type=agent")}>For agents</Link>
            <Link href={siteUrl("panel", "/signup?type=agency")}>For agencies</Link>
          </div>
          <div className="b-qcol">
            <b>Company</b>
            <Link href="/about">About us</Link>
            <Link href="/about#faq">FAQs</Link>
            <Link href="/contact">Contact us</Link>
            <Link href="/contact?tab=complaint">File a complaint</Link>
          </div>
        </div>
        <div className="bottom">
          <span>© {new Date().getFullYear()} LEADS. Every listing visited, papers seen.</span>
          <nav aria-label="Footer">
            <Link href="/saved">Saved homes</Link>
            <Link href="/contact">Help</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
