import Link from "next/link";
import { fill } from "@/lib/site-content/fields";
import { siteUrl } from "@/lib/sites";
import { CATEGORIES, entryPath } from "../catalog";
import { quickColumns } from "../quick";
import { searchHref } from "../query";
import { phoneE164, whatsappHref } from "../format";
import type { FooterData, NavData } from "../types";
import { Logo } from "./Logo";
import { SocialLinks } from "./SocialLinks";
import { SupportLink } from "./SupportDialog";

type FooterText = Record<
  | "browse"
  | "text"
  | "buy"
  | "cities"
  | "sell"
  | "company"
  | "contact"
  | "copyright",
  string
>;

/**
 * Footer (DESIGN_GUIDE 4.9): quick links per city in the same group order as the header, then the
 * company columns and social links. Every link is a real search URL, which also helps SEO.
 */
export function Footer({
  data,
  nav,
  text,
  message,
}: {
  data: FooterData;
  nav: NavData;
  text: FooterText;
  message: string;
}) {
  const first = data.cities[0]?.city.slug ?? "";
  const c = data.contact;
  return (
    <footer className="b-foot">
      <div className="b-wrap">
        <section className="b-fcta" aria-labelledby="fcta-title">
          <div>
            <h2 id="fcta-title">
              Selling property in{" "}
              {data.cities.map((x) => x.city.name).join(" or ") || "your city"}?
            </h2>
            <p>
              List it once. We reach likely buyers on WhatsApp and send you the
              ones who say yes.
            </p>
          </div>
          <div className="acts">
            <a href={siteUrl("sell")} className="b-btn k">
              List your property
            </a>
            <Link href={first ? searchHref(first, {}) : "/"} className="b-btn">
              Browse properties
            </Link>
            {c.whatsapp && (
              <a
                href={whatsappHref(c.whatsapp, message)}
                target="_blank"
                rel="noopener noreferrer"
                className="b-btn"
              >
                WhatsApp us
              </a>
            )}
          </div>
        </section>

        <section className="quick" aria-labelledby="quick-title">
          <h2 id="quick-title">{text.browse}</h2>
          <div className="b-qtabs">
            {data.cities.map(({ city }, i) => (
              <input
                key={city.id}
                type="radio"
                name="foot-city"
                id={`foot-${city.slug}`}
                defaultChecked={i === 0}
                aria-label={city.name}
              />
            ))}
            <div className="tabs" aria-hidden="true">
              {data.cities.map(({ city }) => (
                <label key={city.id} htmlFor={`foot-${city.slug}`}>
                  {city.name}
                </label>
              ))}
            </div>
            {data.cities.map(({ city, popular }) => (
              <section
                key={city.id}
                className="b-qpanel"
                aria-label={`Property in ${city.name}`}
              >
                {quickColumns(city, popular).map((col) => (
                  <div key={col.title} className="b-qcol">
                    <b>{col.title}</b>
                    {col.links.map((l) => (
                      <Link key={l.href} href={l.href}>
                        {l.label}
                      </Link>
                    ))}
                  </div>
                ))}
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
            <p>
              {fill(text.text, {
                cities: data.cities.map((c) => c.city.name).join(" and "),
              })}
            </p>
            {data.social.length > 0 && (
              <nav className="b-social" aria-label="LEADS on social media">
                <SocialLinks items={data.social} size={18} />
              </nav>
            )}
          </div>
          <div className="cols">
            <div className="b-qcol">
              <b>{text.buy}</b>
              {CATEGORIES.map((c) => (
                <Link key={c.slug} href={entryPath(first, { type: c.slug })}>
                  {c.title}
                </Link>
              ))}
              <Link href={searchHref(first, { view: "map" })}>Map search</Link>
            </div>
            <div className="b-qcol">
              <b>{text.cities}</b>
              {nav.cities.map((c) => (
                <Link key={c.id} href={`/?city=${c.slug}`}>
                  Property in {c.name}
                </Link>
              ))}
            </div>
            <div className="b-qcol">
              <b>{text.sell}</b>
              <Link href={siteUrl("sell")}>List your property</Link>
              <Link href={siteUrl("panel", "/signup?type=agent")}>
                For agents
              </Link>
              <Link href={siteUrl("panel", "/signup?type=agency")}>
                For agencies
              </Link>
            </div>
            <div className="b-qcol">
              <b>{text.company}</b>
              <Link href="/about">About us</Link>
              <Link href="/blog">Blog</Link>
              <Link href="/about#faq">FAQs</Link>
              <SupportLink>Contact us</SupportLink>
              <SupportLink complaint>File a complaint</SupportLink>
            </div>
            {(c.phone || c.whatsapp || c.email || c.office) && (
              <address className="b-qcol">
                <b>{text.contact}</b>
                {c.phone && <a href={`tel:${phoneE164(c.phone)}`}>{c.phone}</a>}
                {c.whatsapp && (
                  <a
                    href={whatsappHref(c.whatsapp, message)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    WhatsApp {c.whatsapp}
                  </a>
                )}
                {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                {c.office && <span>{c.office}</span>}
                {c.hours && <span>{c.hours}</span>}
              </address>
            )}
          </div>
        </div>
        <div className="bottom">
          <span>
            {fill(text.copyright, { year: new Date().getFullYear() })}
          </span>
          <nav aria-label="Footer">
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/terms">Terms and conditions</Link>
            <Link href="/saved">Saved homes</Link>
            <SupportLink>Help</SupportLink>
          </nav>
        </div>
      </div>
    </footer>
  );
}
