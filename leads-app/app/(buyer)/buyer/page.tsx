import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { DarkBand, Kpis, SectionHead, SeeAll, TrustStrip } from "@/features/buyer/components/Blocks";
import { HeroScene } from "@/features/buyer/components/HeroScene";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { searchHref } from "@/features/buyer/query";
import { siteUrl } from "@/lib/sites";
import { buyerCities, homeData } from "@/server/modules/buyer/catalog";

type Props = { searchParams: Promise<{ city?: string }> };

async function cityFrom(searchParams: Props["searchParams"]) {
  const { city } = await searchParams;
  const cities = await buyerCities();
  return city ? (cities.find((c) => c.slug === city) ?? null) : (cities[0] ?? null);
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const city = await cityFrom(searchParams);
  if (!city) return {};
  return {
    title: { absolute: `Checked property for sale in ${city.name} | LEADS` },
    description: `Houses, flats, plots and shops for sale in ${city.name}. Every listing visited by our team and its papers seen. Free for buyers.`,
    alternates: { canonical: city.slug === (await buyerCities())[0]?.slug ? "/" : `/?city=${city.slug}` },
  };
}

/** Buyer home (DESIGN_GUIDE 4): hero, trust strip, one section per group in nav order, how it works, popular searches. */
export default async function BuyerHome({ searchParams }: Props) {
  const city = await cityFrom(searchParams);
  if (!city) notFound();
  const home = await homeData(city);

  return (
    <div className="b-pane">
      <div className="b-wrap">
        <section className="b-hero">
          <div className="copy">
            <span className="b-eyebrow">
              <i />
              {home.total} checked listings in {city.name}
            </span>
            <h1>
              Buy property in {city.name}, <span className="b-hl">checked</span> before you visit.
            </h1>
            <p className="b-lead">Houses, apartments, plots and shops. Our team visits every listing and sees the papers first. Browse free and talk to the seller directly.</p>
            <div className="b-row" style={{ gap: 12 }}>
              <Link href={searchHref(city.slug)} className="b-btn y lg">
                Browse properties
                <Icon name="arrow" size={16} strokeWidth={2.4} />
              </Link>
              <Link href={searchHref(city.slug, { view: "map" })} className="b-btn lg" style={{ background: "transparent" }}>
                <Icon name="map" size={17} strokeWidth={2.2} />
                Explore the map
              </Link>
            </div>
            <div style={{ marginTop: 8 }}>
              <Kpis
                items={[
                  { value: String(home.total), label: "Checked listings" },
                  { value: String(home.areas), label: "Areas covered" },
                  { value: "PKR 0", label: "Fee for buyers" },
                ]}
              />
            </div>
          </div>
          <HeroScene pins={home.pins} cityName={city.name} />
        </section>

        <TrustStrip />

        {home.sections.map((sec) => (
          <section key={sec.slug} className="b-sec" aria-labelledby={`sec-${sec.slug}`}>
            <SectionHead id={`sec-${sec.slug}`} title={sec.title} sub={sec.sub} action={sec.count > 0 && <SeeAll href={searchHref(city.slug, { type: sec.slug })}>See all {sec.count}</SeeAll>} />
            <nav className="b-chips scroll" aria-label={`${sec.label} types`}>
              <Link href={searchHref(city.slug, { type: sec.slug })} className="b-chip on" aria-current="true">
                All <span className="n">{sec.count}</span>
              </Link>
              {sec.kinds.map((k) => (
                <Link key={k.slug} href={searchHref(city.slug, { type: sec.slug, kind: k.slug })} className="b-chip">
                  {k.plural} <span className="n">{k.count}</span>
                </Link>
              ))}
            </nav>
            {sec.cards.length ? (
              <div className="b-grid">
                {sec.cards.map((c) => (
                  <ListingCard key={c.id} c={c} />
                ))}
              </div>
            ) : (
              <div className="b-empty">
                <b>No checked {sec.label.toLowerCase()} listings in {city.name} yet</b>
                <span className="b-muted">New listings go live as soon as our team has visited them.</span>
              </div>
            )}
          </section>
        ))}

        <section className="b-sec" aria-labelledby="how">
          <SectionHead id="how" title="How buying on LEADS works" action={<SeeAll href="/about">How we check a listing</SeeAll>} />
          <div className="b-howto">
            <div>
              <em>01</em>
              <b>Search for free</b>
              <span>Filter by sector, marla, budget and papers. Use the map to draw the exact streets you want.</span>
            </div>
            <div>
              <em>02</em>
              <b>Every home is checked</b>
              <span>Our team visits, sees the registry or file and compares the price with the area before a listing goes live.</span>
            </div>
            <div>
              <em>03</em>
              <b>Talk to the seller</b>
              <span>Verify your phone once. Then see the number, WhatsApp them or book a visit in two taps.</span>
            </div>
          </div>
          <div>
            <Link href={searchHref(city.slug)} className="b-btn y">
              Start browsing
              <Icon name="arrow" size={16} strokeWidth={2.4} />
            </Link>
          </div>
        </section>

        {home.popular.length > 0 && (
          <section className="b-sec" aria-labelledby="popular">
            <SectionHead id="popular" title={`Popular searches in ${city.name}`} sub="What buyers look for most this month" />
            <div className="b-pop">
              {home.popular.map((q) => (
                <Link key={q.href} href={q.href}>
                  <span>{q.label}</span>
                  <span className="n">{q.count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <DarkBand
          title="Selling a house or plot?"
          text="LEADS finds people who want to buy it and sends you the ones who say yes."
          action={
            <Link href={siteUrl("sell")} className="b-btn y lg">
              List with LEADS
            </Link>
          }
        />
      </div>
    </div>
  );
}
