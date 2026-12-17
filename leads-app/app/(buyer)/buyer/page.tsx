import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeeAll, TrustBand } from "@/features/buyer/components/Blocks";
import { BlogSection } from "@/features/buyer/components/Blog";
import { ContactSection } from "@/features/buyer/components/ContactSection";
import { HeroStage } from "@/features/buyer/components/HeroStage";
import { ScrollProgress } from "@/features/buyer/components/ScrollProgress";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { Rail } from "@/features/buyer/components/Rail";
import { Reveal } from "@/features/buyer/components/Reveal";
import { searchHref } from "@/features/buyer/query";
import { fill } from "@/lib/site-content/fields";
import { latestPosts } from "@/server/modules/buyer/blog";
import { buyerCities, cityAreas, homeData } from "@/server/modules/buyer/catalog";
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
  const [home, posts, c, areaTree] = await Promise.all([homeData(city), latestPosts(4), siteContent("home"), cityAreas(city.id)]);
  const facts = { city: city.name, count: home.total, properties: home.total, areas: home.areas, cities: (await buyerCities()).length };
  const heading = {
    residential: { title: c.headings.residentialTitle, sub: c.headings.residentialSub },
    commercial: { title: c.headings.commercialTitle, sub: c.headings.commercialSub },
    land: { title: c.headings.landTitle, sub: c.headings.landSub },
  };

  return (
    <div className="b-pane">
      <ScrollProgress />
      <div className="b-wrap">
        <HeroStage
          key={city.slug}
          city={city}
          listings={home.pins}
          areas={areaTree.map((a) => ({ slug: a.slug, name: a.name }))}
          eyebrow={fill(c.hero.eyebrow, facts)}
          title={fill(c.hero.title, facts)}
          highlight={fill(c.hero.highlight, facts)}
          text={fill(c.hero.text, facts)}
          primary={c.hero.primary}
          secondary={c.hero.secondary}
          stats={c.stats.items.map((k) => ({ value: fill(k.value, facts), label: k.label }))}
          mapHref={searchHref(city.slug, { view: "map" })}
        />

        {home.sections.map((sec, n) => (
          <Reveal key={sec.slug} className={n % 2 ? "from-r" : "from-l"} perch={sec.slug}>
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
                  sec.types.some((t) => t.count > 0) && <nav className="b-chips scroll" aria-label={`${sec.label} types`}>
                    {sec.types
                      .filter((t) => t.count > 0)
                      .map((t) => (
                        <Link key={t.slug} href={searchHref(city.slug, { type: sec.slug, sub: t.slug })} className="b-chip">
                          {t.plural} <span className="n">{t.count}</span>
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

      {c.reasons.show && (
        <Reveal perch="reasons">
          <TrustBand items={c.reasons.items} />
        </Reveal>
      )}

      <div className="b-wrap">
        {c.blog.show && posts.length > 0 && (
          <Reveal perch="blog">
            <BlogSection posts={posts} text={c.blog} />
          </Reveal>
        )}
        {c.cta.show && (
          <Reveal perch="contact">
            <ContactSection />
          </Reveal>
        )}
      </div>
    </div>
  );
}
