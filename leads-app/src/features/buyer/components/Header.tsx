"use client";

import { LampToggle } from "@/components/brand/LampToggle";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { buyerLogout } from "@/lib/api";
import { siteUrl } from "@/lib/sites";
import { entryOf, nested } from "../catalog";
import { phoneE164, whatsappHref } from "../format";
import { searchHref } from "../query";
import type { City, FooterData, NavData } from "../types";
import { useBuyer } from "./BuyerProvider";
import { Logo } from "./Logo";
import { SocialLinks } from "./SocialLinks";
import { useCity } from "./useCity";

/** True on a city's search page (/<city>). */
const onSearch = (cities: City[], path: string) => cities.some((c) => path === `/${c.slug}`);

/** Top bar: how to reach us, the city switch and our social pages. All of it comes from Website Settings > Home Page > Header. */
export function TopBar({ cities, contact: c, social, message }: { cities: City[]; contact: FooterData["contact"]; social: FooterData["social"]; message: string }) {
  const city = useCity(cities);
  const path = usePathname();
  const params = useSearchParams();
  const hrefFor = (to: City) => {
    if (onSearch(cities, path)) {
      const qs = new URLSearchParams(params.toString());
      qs.delete("area");
      qs.delete("within");
      qs.delete("page");
      const s = qs.toString();
      return `/${to.slug}${s ? `?${s}` : ""}`;
    }
    return `/?city=${to.slug}`;
  };
  return (
    <div className="b-top">
      <div className="b-wrap">
        <address className="reach">
          {c.phone && (
            <a href={`tel:${phoneE164(c.phone)}`} aria-label={`Call LEADS on ${c.phone}`}>
              <Icon name="phone" size={14} strokeWidth={2.2} />
              <span>{c.phone}</span>
            </a>
          )}
          {c.whatsapp && (
            <a href={whatsappHref(c.whatsapp, message)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp LEADS on ${c.whatsapp}`}>
              <Icon name="whatsapp" size={15} strokeWidth={2.2} />
              <span>{c.whatsapp}</span>
            </a>
          )}
          {c.email && (
            <a href={`mailto:${c.email}`} aria-label={`Email LEADS at ${c.email}`}>
              <Icon name="mail" size={14} strokeWidth={2.2} />
              <span>{c.email}</span>
            </a>
          )}
        </address>
        <span className="right">
          <nav className="b-cities" aria-label="City">
            {cities.map((x) => (
              <Link key={x.id} href={hrefFor(x)} aria-current={city?.id === x.id ? "true" : undefined}>
                {x.name}
              </Link>
            ))}
          </nav>
          {social.length > 0 && (
            <nav className="soc" aria-label="LEADS on social media">
              <SocialLinks items={social} size={15} />
            </nav>
          )}
        </span>
      </div>
    </div>
  );
}

type MenuText = Record<"map" | "blog" | "about" | "contact" | "sell" | "signIn", string>;

export function Header({ nav, text }: { nav: NavData; text: MenuText }) {
  const pages = [
    { label: text.blog, href: "/blog" },
    { label: text.about, href: "/about" },
    { label: text.contact, href: "/contact" },
  ];
  const city = useCity(nav.cities);
  const path = usePathname();
  const params = useSearchParams();
  const { state, need } = useBuyer();
  const mobile = useRef<HTMLDetailsElement>(null);
  const slug = city?.slug ?? nav.cities[0]?.slug ?? "";
  const searching = onSearch(nav.cities, path);
  const activeType = searching ? params.get("type") : (entryOf(path.split("/")[2] ?? "")?.type ?? null);
  const onMap = searching && params.get("view") === "map";

  // close the mobile menu after navigating
  useEffect(() => {
    if (mobile.current) mobile.current.open = false;
  }, [path, params]);

  return (
    <header className="b-head">
      <div className="b-wrap">
        <Link href={city ? `/?city=${city.slug}` : "/"} className="b-logo" aria-label="LEADS home">
          <Logo />
          leads
        </Link>

        <nav className="b-nav" aria-label="Main">
          {nav.categories.map((cat) => (
            <div key={cat.slug} className="b-dd">
              <Link href={searchHref(slug, { type: cat.slug })} className="b-navl" aria-haspopup="true" aria-current={activeType === cat.slug ? "true" : undefined}>
                {cat.label}
                <Icon name="chevd" size={12} strokeWidth={2.8} className="caret" />
              </Link>
              <div className="b-menu" role="menu" aria-label={`${cat.label} types`}>
                <div className="b-mi">
                  <Link href={searchHref(slug, { type: cat.slug })} className="all" role="menuitem">
                    All {cat.label.toLowerCase()}
                    <span className="n">{cat.count}</span>
                  </Link>
                </div>
                {!nested(cat).length &&
                  cat.kinds[0]?.byCity.map(({ city: c, count }) => (
                    <div key={c.id} className="b-mi">
                      <Link href={searchHref(c.slug, { type: cat.slug })} role="menuitem">
                        In {c.name}
                        <span className="n">{count}</span>
                      </Link>
                    </div>
                  ))}
                {nested(cat).map((k) => (
                  <div key={k.slug} className="b-mi">
                    <Link href={searchHref(slug, { type: cat.slug, kind: k.slug })} role="menuitem" aria-haspopup="true">
                      {k.plural}
                      <span className="n">
                        {k.count}
                        <Icon name="next" size={12} strokeWidth={2.6} />
                      </span>
                    </Link>
                    <div className="b-sub" role="menu" aria-label={`${k.plural} by city`}>
                      <span className="cap">{k.plural} in</span>
                      {k.byCity.map(({ city: c, count }) => (
                        <Link key={c.id} href={searchHref(c.slug, { type: cat.slug, kind: k.slug })} role="menuitem">
                          {c.name}
                          <span className="n">{count}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Link href={searchHref(slug, { view: "map" })} className="b-navl" aria-current={onMap ? "true" : undefined}>
            {text.map}
          </Link>
          {pages.map((s) => (
            <Link key={s.href} href={s.href} className="b-navl" aria-current={path === s.href || path.startsWith(`${s.href}/`) ? "page" : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>

        <div className="b-hright">
          <Link href={siteUrl("sell")} className="b-btn sm o2 b-hide-xl">
            {text.sell}
          </Link>
          <Link href="/saved" className="b-btn sm o2 b-saved" aria-label={`Saved homes, ${state.saved.length}`}>
            <Icon name="heart" size={16} strokeWidth={2.2} />
            <span className="count">{state.saved.length}</span>
          </Link>
          {state.signedIn ? (
            <button
              type="button"
              className="b-btn sm q b-hide-m"
              onClick={async () => {
                await buyerLogout().catch(() => {});
                window.location.assign("/");
              }}
            >
              Sign out
            </button>
          ) : (
            <button type="button" className="b-btn sm k b-hide-m" onClick={() => need("signin")}>
              {text.signIn}
            </button>
          )}
          <LampToggle />
          <details ref={mobile} className="b-mnav">
            <summary className="b-ib" aria-label="Menu">
              <Icon name="menu" size={18} />
            </summary>
            <div className="b-mpanel">
              {nav.categories.map((cat) => (
                <details key={cat.slug}>
                  <summary>
                    {cat.label}
                    <Icon name="chevd" size={14} className="caret" />
                  </summary>
                  <div className="links">
                    <Link href={searchHref(slug, { type: cat.slug })}>
                      All {cat.label.toLowerCase()}
                      <span className="n">{cat.count}</span>
                    </Link>
                    {nested(cat).map((k) => (
                      <Link key={k.slug} href={searchHref(slug, { type: cat.slug, kind: k.slug })}>
                        {k.plural}
                        <span className="n">{k.count}</span>
                      </Link>
                    ))}
                  </div>
                </details>
              ))}
              <Link href={searchHref(slug, { view: "map" })}>{text.map}</Link>
              {pages.map((s) => (
                <Link key={s.href} href={s.href}>
                  {s.label}
                </Link>
              ))}
              <Link href={siteUrl("sell")}>{text.sell}</Link>
              {!state.signedIn && (
                <button type="button" className="b-btn k wide" style={{ marginTop: 16 }} onClick={() => need("signin")}>
                  {text.signIn}
                </button>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
