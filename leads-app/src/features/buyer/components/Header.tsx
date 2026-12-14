"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { buyerLogout } from "@/lib/api";
import { siteUrl } from "@/lib/sites";
import { entryOf } from "../catalog";
import { searchHref } from "../query";
import type { City, NavData } from "../types";
import { useBuyer } from "./BuyerProvider";
import { Logo } from "./Logo";
import { useCity } from "./useCity";

/** True on a city's search page (/<city>). */
const onSearch = (cities: City[], path: string) => cities.some((c) => path === `/${c.slug}`);

/** Top bar: promise, city switch, seller link (DESIGN_GUIDE 4.1). */
export function TopBar({ cities }: { cities: City[] }) {
  const city = useCity(cities);
  const path = usePathname();
  const params = useSearchParams();
  const hrefFor = (c: City) => {
    if (onSearch(cities, path)) {
      const qs = new URLSearchParams(params.toString());
      qs.delete("area");
      qs.delete("within");
      qs.delete("page");
      const s = qs.toString();
      return `/${c.slug}${s ? `?${s}` : ""}`;
    }
    return `/?city=${c.slug}`;
  };
  return (
    <div className="b-top">
      <div className="b-wrap">
        <span className="msg">
          <Icon name="check" size={15} strokeWidth={2.6} />
          Free for buyers. Every listing is visited and its papers checked.
        </span>
        <span className="right">
          <nav className="b-cities" aria-label="City">
            {cities.map((c) => (
              <Link key={c.id} href={hrefFor(c)} aria-current={city?.id === c.id ? "true" : undefined}>
                {c.name}
              </Link>
            ))}
          </nav>
          <Link href={siteUrl("sell")} className="sell b-hide-m">
            List your property →
          </Link>
        </span>
      </div>
    </div>
  );
}

const STATIC = [
  { label: "About us", href: "/about" },
  { label: "Contact", href: "/contact" },
];

export function Header({ nav }: { nav: NavData }) {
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
                {cat.kinds.map((k) => (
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
            Map search
          </Link>
          {STATIC.map((s) => (
            <Link key={s.href} href={s.href} className="b-navl" aria-current={path === s.href ? "page" : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>

        <div className="b-hright">
          <Link href={siteUrl("sell")} className="b-btn sm o2 b-hide-xl">
            Sell with LEADS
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
              Sign in
            </button>
          )}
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
                    {cat.kinds.map((k) => (
                      <Link key={k.slug} href={searchHref(slug, { type: cat.slug, kind: k.slug })}>
                        {k.plural}
                        <span className="n">{k.count}</span>
                      </Link>
                    ))}
                  </div>
                </details>
              ))}
              <Link href={searchHref(slug, { view: "map" })}>Map search</Link>
              {STATIC.map((s) => (
                <Link key={s.href} href={s.href}>
                  {s.label}
                </Link>
              ))}
              <Link href={siteUrl("sell")}>Sell with LEADS</Link>
              {!state.signedIn && (
                <button type="button" className="b-btn k wide" style={{ marginTop: 16 }} onClick={() => need("signin")}>
                  Sign in
                </button>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
