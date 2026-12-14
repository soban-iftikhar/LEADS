import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Kpis, SeeAll, TrustBand } from "@/features/buyer/components/Blocks";
import { BlogSection } from "@/features/buyer/components/Blog";
import { ContactSection } from "@/features/buyer/components/ContactSection";
import { HeroScene } from "@/features/buyer/components/HeroScene";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { Rail } from "@/features/buyer/components/Rail";
import { Reveal } from "@/features/buyer/components/Reveal";
import { nested } from "@/features/buyer/catalog";
import { searchHref } from "@/features/buyer/query";
import { fill } from "@/lib/site-content/fields";
import { latestPosts } from "@/server/modules/buyer/blog";
import { buyerCities, homeData } from "@/server/modules/buyer/catalog";
import { siteContent } from "@/server/modules/site/content";

type Props = { searchParams: Promise<{ city?: string }> };

async function cityFrom(searchParams: Props["searchParams"]) {
  const { city } = await searchParams;
  const cities = await buyerCities();
  return city ? (cities.find((c) => c.slug === city) ?? null) : (cities[0] ?? null);
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const city = await cityFrom(searchParams);
  if (!city) return {};
  const { seo } = await siteContent("home");
  return {
    title: { absolute: fill(seo.title, { city: city.name }) },
    description: fill(seo.description, { city: city.name }),
    alternates: { canonical: city.slug === (await buyerCities())[0]?.slug ? "/" : `/?city=${city.slug}` },
  };
}

/** Buyer home (DESIGN_GUIDE 4): hero, one row per group in nav order, four reasons to use LEADS, articles, contact form. */
export default async function BuyerHome({ searchParams }: Props) {
  const city = await cityFrom(searchParams);
  if (!city) notFound();
  const [home, posts, c] = await Promise.all([homeData(city), latestPosts(4), siteContent("home")]);
  const facts = { city: city.name, count: home.total, properties: home.total, areas: home.areas, cities: (await buyerCities()).length };
  const heading = {
    residential: { title: c.headings.residentialTitle, sub: c.headings.residentialSub },
    commercial: { title: c.headings.commercialTitle, sub: c.headings.commercialSub },
    land: { title: c.headings.landTitle, sub: c.headings.landSub },
  };

  return (
    <div className="b-pane">
      <div className="b-wrap">
        <section className="b-hero">
          <div className="copy">
            <span className="b-eyebrow">
              <i />
              {fill(c.hero.eyebrow, facts)}
            </span>
            <h1>
              {fill(c.hero.title, facts)} <span className="b-hl">{fill(c.hero.highlight, facts)}</span>
            </h1>
            <p className="b-lead">{fill(c.hero.text, facts)}</p>
            <div className="b-row" style={{ gap: 12 }}>
              <Link href={searchHref(city.slug)} className="b-btn y lg">
                {c.hero.primary}
                <Icon name="arrow" size={16} strokeWidth={2.4} />
              </Link>
              <Link href={searchHref(city.slug, { view: "map" })} className="b-btn lg" style={{ background: "transparent" }}>
                <Icon name="map" size={17} strokeWidth={2.2} />
                {c.hero.secondary}
              </Link>
            </div>
            <div style={{ marginTop: 8 }}>
              <Kpis items={c.stats.items.map((k) => ({ value: fill(k.value, facts), label: k.label }))} />
            </div>
          </div>
          <HeroScene pins={home.pins} cityName={city.name} />
        </section>

        {home.sections.map((sec) => (
          <Reveal key={sec.slug}>
            <section className="b-sec" aria-labelledby={`sec-${sec.slug}`}>
              <Rail
                label={heading[sec.slug].title}
                head={
                  <div>
                    <h2 id={`sec-${sec.slug}`}>{heading[sec.slug].title}</h2>
                    {heading[sec.slug].sub && <p>{heading[sec.slug].sub}</p>}
                  </div>
                }
                actions={sec.count > 0 && <SeeAll href={searchHref(city.slug, { type: sec.slug })}>{fill(c.headings.seeAll, { ...facts, count: sec.count })}</SeeAll>}
                below={
                  nested(sec).length > 0 && <nav className="b-chips scroll" aria-label={`${sec.label} types`}>
                    {nested(sec).map((k) => (
                      <Link key={k.slug} href={searchHref(city.slug, { type: sec.slug, kind: k.slug })} className="b-chip">
                        {k.plural} <span className="n">{k.count}</span>
                      </Link>
                    ))}
                  </nav>
                }
              >
                {sec.cards.map((c) => (
                  <ListingCard key={c.id} c={c} />
                ))}
              </Rail>
              {!sec.cards.length && (
                <div className="b-empty">
                  <b>
                    No {sec.title.toLowerCase()} in {city.name} yet
                  </b>
                  <span className="b-muted">{c.headings.empty}</span>
                </div>
              )}
            </section>
          </Reveal>
        ))}
      </div>

      {c.reasons.show && <TrustBand items={c.reasons.items} />}

      <div className="b-wrap">
        {c.blog.show && posts.length > 0 && (
          <Reveal>
            <BlogSection posts={posts} text={c.blog} />
          </Reveal>
        )}
        {c.cta.show && (
          <Reveal>
            <ContactSection />
          </Reveal>
        )}
      </div>
    </div>
  );
}
