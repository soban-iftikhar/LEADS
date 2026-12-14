import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { areaBySlugs } from "@/server/modules/catalog/service";
import { siteUrl } from "@/lib/sites";
import { siteContentOr } from "@/server/modules/site/content";

type Params = { city: string; area: string };

// areas are rows in config.localities: a new one has a page as soon as an admin adds it
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { city, area } = await params;
  const loc = await areaBySlugs(city, area);
  if (!loc) return {};
  return {
    title: { absolute: `Sell your property in ${loc.name}, ${loc.region} | LEADS` },
    description: `List your house or plot in ${loc.name}. LEADS messages people nearby who might buy it and sends you the ones who reply yes.`,
    alternates: { canonical: `/${city}/${area}` },
  };
}

/** SEO landing page for one area of an active city. */
export default async function AreaPage({ params }: { params: Promise<Params> }) {
  const { city, area } = await params;
  const loc = await areaBySlugs(city, area);
  if (!loc) notFound();
  const { hero, header } = await siteContentOr("sell");
  return (
    <>
      <MarketingHeader home={false} />
      <main>
        <section className="sec" aria-labelledby="area-h" style={{ paddingBottom: "clamp(48px,6vw,80px)" }}>
          <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 900 }}>
            <span className="chip" style={{ alignSelf: "flex-start" }}>
              <i />
              {loc.name}, {loc.region}
            </span>
            <h1 id="area-h" className="h2" style={{ margin: 0 }}>
              Sell your property in <span className="mk go">{loc.name}.</span>
            </h1>
            <p className="lead">
              {hero.text} <b style={{ color: "var(--ink)" }}>{hero.quote}</b>
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <Link href={siteUrl("panel", "/signup")} className="btn b-m np">
                {hero.primary}
              </Link>
              <Link href="/#how" className="btn np">
                {header.how}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </>
  );
}
