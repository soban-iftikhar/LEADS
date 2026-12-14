import type { Metadata } from "next";
import Link from "next/link";
import { DarkBand, JsonLd, Kpis, SectionHead, TrustStrip } from "@/features/buyer/components/Blocks";
import { FaqSection } from "@/features/buyer/components/FaqSection";
import { faqLd } from "@/features/buyer/faq";
import { searchHref } from "@/features/buyer/query";
import { fill } from "@/lib/site-content/fields";
import { buyerCities, siteTotals } from "@/server/modules/buyer/catalog";
import { siteContent } from "@/server/modules/site/content";

// the numbers come from live listings
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await siteContent("about");
  return { title: seo.title, description: seo.description, alternates: { canonical: "/about" } };
}

export default async function AboutPage() {
  const [cities, totals, c, faq, home] = await Promise.all([buyerCities(), siteTotals(), siteContent("about"), siteContent("questions"), siteContent("home")]);
  const names = { cities: cities.map((x) => x.name).join(" and ") };
  const facts = { properties: totals.listings, areas: totals.areas, cities: totals.cities };
  return (
    <div className="b-wrap b-pane">
      {faq.heading.show && <JsonLd data={faqLd(faq.list.items)} />}
      <section className="b-intro">
        <div className="left">
          <span className="b-eyebrow">
            <i />
            {c.hero.eyebrow}
          </span>
          <h1 className="b-title">
            {fill(c.hero.title, names)} <span className="b-hl">{c.hero.highlight}</span>
          </h1>
        </div>
        <p className="b-lead">{fill(c.hero.text, names)}</p>
      </section>
      <Kpis items={c.stats.items.map((k) => ({ value: fill(k.value, facts), label: k.label }))} />
      {c.steps.show && (
        <section className="b-sec" aria-labelledby="steps">
          <SectionHead id="steps" title={c.steps.title} />
          <div className="b-steps">
            {c.steps.items.map((s, i) => (
              <div key={s.title} className="b-step">
                <em>{i + 1}</em>
                <b>{s.title}</b>
                <span>{s.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {c.promise.show && (
        <section className="b-sec" aria-labelledby="promise">
          <SectionHead id="promise" title={c.promise.title} />
          <TrustStrip items={home.reasons.items} label={c.promise.title} />
        </section>
      )}
      {faq.heading.show && <FaqSection items={faq.list.items} text={faq.heading} />}
      {c.cta.show && (
        <DarkBand
          title={c.cta.title}
          text={c.cta.text}
          action={
            <Link href={cities[0] ? searchHref(cities[0].slug) : "/"} className="b-btn y lg">
              {c.cta.button}
            </Link>
          }
        />
      )}
    </div>
  );
}
