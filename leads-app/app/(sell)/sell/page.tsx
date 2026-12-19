import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Fragment } from "react";
import { AgencyTabs } from "@/components/marketing/AgencyTabs";
import { AskGhar } from "@/components/marketing/AskGhar";
import { LeadExplorer } from "@/components/marketing/LeadExplorer";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { PromiseCalculator } from "@/components/marketing/PromiseCalculator";
import { ScrollMotion } from "@/components/marketing/ScrollMotion";
import { StreetStory } from "@/components/marketing/StreetStory";
import { faqJsonLd, orgJsonLd, serviceJsonLd } from "@/components/marketing/content";
import { groupPk } from "@/lib/format";
import { fill } from "@/lib/site-content/fields";
import { siteUrl } from "@/lib/sites";
import { activePlans, activeRegions } from "@/server/modules/catalog/service";
import { siteContentOr } from "@/server/modules/site/content";
import type { PackagePlan } from "@/types/api";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await siteContentOr("sell");
  return { title: { absolute: seo.title }, description: seo.description, alternates: { canonical: "/" }, openGraph: { title: seo.title, description: seo.description, type: "website" } };
}

const Tick = () => (
  <svg className="lp-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

/** A section title with its marked words. */
const Title = ({ id, text, marked, end }: { id: string; text: string; marked?: string; end?: string }) => (
  <h2 id={id}>
    {text}
    {marked && <> <span className="mk">{marked}</span></>}
    {end && ` ${end}`}
  </h2>
);

/** Active cities for the structured data; the page still renders if the database is down. */
async function cities(): Promise<string[]> {
  try {
    return (await activeRegions()).map((r) => r.name);
  } catch (e) {
    unstable_rethrow(e);
    return [];
  }
}

async function plans(): Promise<PackagePlan[]> {
  try {
    return await activePlans();
  } catch (e) {
    unstable_rethrow(e);
    return [];
  }
}

/**
 * The seller site's home (DR-66). One idea per section, in the order a seller asks: what is this, how
 * does it work, why not a portal, what do I get, what does it cost, what if it fails, is it for me.
 * `data-topic` names the section for Ghar; `data-perch` is where he sits on wide screens.
 */
export default async function LandingPage() {
  const [planList, cityList, c] = await Promise.all([plans(), cities(), siteContentOr("sell")]);
  const names = { cities: cityList.join(" and ") || "Pakistan" };
  const questions = c.questions.items.map((f) => ({ q: f.q, a: fill(f.a, names) }));
  const startHref = siteUrl("panel", "/signup");
  const packages = planList.map((plan) => {
    const own = c.pricing.plans.find((x) => x.name.toLowerCase() === plan.name.toLowerCase());
    return {
      plan,
      line: own?.line ?? "",
      points: own ? own.points.split("\n").map((x) => x.trim()).filter(Boolean) : [`${plan.deliveryDays}-day delivery`, "Money back for missed leads"],
      popular: own?.popular ?? false,
    };
  });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([orgJsonLd(cityList), serviceJsonLd(cityList), ...(c.questions.show ? [faqJsonLd(questions)] : [])]).replace(/</g, "\\u003c") }} />
      <div id="mkt-page" className="lp">
        <ScrollMotion rootId="mkt-page" />
        <MarketingHeader />
        <main>
          <section className="hero" aria-labelledby="h1" data-topic="start">
            <div className="wrap">
              <p className="kicker rise">{fill(c.hero.eyebrow, names)}</p>
              <h1 id="h1">
                {c.hero.title.split(/\s+/).map((w, i) => (
                  <Fragment key={w + i}>
                    {i > 0 && " "}
                    <span className={w === c.hero.highlight ? "w mk go" : "w"} style={{ animationDelay: `${(0.05 + i * 0.05).toFixed(2)}s` }}>
                      {w}
                    </span>
                  </Fragment>
                ))}
              </h1>
              <div className="hero-row rise">
                <p>
                  {c.hero.text} <b>{c.hero.quote}</b>
                </p>
                <div className="hero-go">
                  <Link href={startHref} className="btn b-m np">
                    {c.hero.primary}
                  </Link>
                  <a href="#pricing" className="btn np">
                    {c.hero.secondary}
                  </a>
                </div>
              </div>
              <ul className="hero-points rise">
                {c.stats.items.map((s) => (
                  <li key={s.title}>
                    <Tick />
                    <span>
                      <b>{s.title}</b> {s.text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {c.steps.show && <StreetStory kicker={c.steps.kicker} title={c.steps.title} highlight={c.steps.highlight} text={c.steps.text} steps={c.steps.items} />}

          {c.problem.show && (
            <section className="sec" aria-labelledby="pain" data-topic="problem">
              <div className="wrap">
                <div className="head rv" data-rv="pain" data-rv-group="pain" data-perch="sell-problem">
                  <p className="kicker">{c.problem.kicker}</p>
                  <Title id="pain" text={c.problem.title} marked={c.problem.highlight} />
                  <p>{c.problem.text}</p>
                </div>
                <div className="vs" data-zoom>
                  <div className="vs-old">
                    <ul>
                      {c.problem.calls.map((call, i) => (
                        <li key={i}>
                          <span>{call.text}</span>
                          <time>{call.time}</time>
                        </li>
                      ))}
                    </ul>
                    <div className="vs-say">
                      <h3>{c.problem.oneTitle}</h3>
                      <p>{c.problem.oneText}</p>
                      <h3>{c.problem.twoTitle}</h3>
                      <p>{c.problem.twoText}</p>
                    </div>
                  </div>
                  <div className="vs-new">
                    <div className="vs-chat">
                      <p>{c.problem.threeAsk}</p>
                      <p>{c.problem.threeReply}</p>
                    </div>
                    <div className="vs-say">
                      <h3>{c.problem.threeTitle}</h3>
                      <p>{c.problem.threeText}</p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {c.lead.show && (
            <section className="sec tint" aria-labelledby="lead-h" data-topic="lead">
              <div className="wrap">
                <LeadExplorer points={c.lead.points}>
                  <div className="head rv" data-rv="lead" data-rv-group="lead">
                    <p className="kicker">{c.lead.kicker}</p>
                    <Title id="lead-h" text={c.lead.title} marked={c.lead.highlight} end={c.lead.end} />
                    <p>{c.lead.text}</p>
                  </div>
                </LeadExplorer>
              </div>
            </section>
          )}

          <section id="pricing" className="sec" aria-labelledby="price-h" data-topic="pricing">
            <div className="wrap">
              <div className="head rv" data-rv="price" data-rv-group="price" data-perch="sell-pricing">
                <p className="kicker">{c.pricing.kicker}</p>
                <Title id="price-h" text={c.pricing.title} marked={c.pricing.highlight} />
                <p>{c.pricing.text}</p>
              </div>
              {packages.length === 0 ? (
                <div className="no-plans">
                  <p>We couldn&apos;t load the packages just now. Refresh the page in a minute to see the prices.</p>
                </div>
              ) : (
                <ul className="plans" data-zoom>
                  {packages.map(({ plan, line, points, popular }) => (
                    <li key={plan.id} className={popular ? "plan pop" : "plan"}>
                      <h3>
                        {plan.name}
                        {popular && <span>{c.pricing.badge}</span>}
                      </h3>
                      {line && <p className="for">{line}</p>}
                      <p className="many">
                        <b>{plan.leadCount}</b> leads
                      </p>
                      <p className="cost">
                        <b>PKR {groupPk(plan.pricePkr)}</b>
                        <span>PKR {groupPk(plan.pricePerLeadPkr)} per lead</span>
                      </p>
                      <ul>
                        {points.map((p) => (
                          <li key={p}>
                            <Tick />
                            {p}
                          </li>
                        ))}
                      </ul>
                      <Link href={startHref} className={popular ? "btn np b-m" : "btn np"}>
                        {fill(c.pricing.button, { package: plan.name })}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {c.promise.show && (
            <section className="promise" aria-labelledby="promise-h" data-topic="promise" data-zoom>
              <div className="promise-in">
                <div className="wrap">
                  <div className="head">
                    <p className="kicker">{c.promise.kicker}</p>
                    <Title id="promise-h" text={c.promise.title} />
                    <p>{c.promise.text}</p>
                  </div>
                  {planList.length > 0 && <PromiseCalculator plans={planList} start={Math.max(0, packages.findIndex((p) => p.popular))} />}
                </div>
              </div>
            </section>
          )}

          {c.agencies.show && (
            <section id="agencies" className="sec" aria-labelledby="ag-h" data-topic="agencies">
              <div className="wrap">
                <AgencyTabs text={c.agencies} />
              </div>
            </section>
          )}

          {c.questions.show && (
            <section id="faq" className="sec faq" aria-labelledby="faq-h" data-topic="questions">
              <div className="wrap">
                <div className="head rv" data-rv="faq" data-rv-group="faq" data-perch="sell-questions">
                  <p className="kicker">{c.questions.kicker}</p>
                  <Title id="faq-h" text={c.questions.title} />
                  <AskGhar>Ask your own question</AskGhar>
                </div>
                <div>
                  {questions.map((f) => (
                    <details key={f.q}>
                      <summary>
                        {f.q}
                        <span className="pm" aria-hidden="true">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                            <path d="M12 5v14M5 12h14" />
                          </svg>
                        </span>
                      </summary>
                      <p>{f.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          )}

          {c.cta.show && (
            <section className="end" aria-labelledby="end-h" data-topic="start" data-zoom>
              <div className="end-in">
                <div className="wrap">
                  <div>
                    <h2 id="end-h">{c.cta.title}</h2>
                    <p>{c.cta.text}</p>
                    <Link href={startHref} className="btn np">
                      {c.cta.button}
                    </Link>
                  </div>
                  <div className="post" aria-hidden="true">
                    <span className="pole" />
                    <span className="arm" />
                    <div className="hang">
                      <span className="chain" style={{ left: 20 }} />
                      <span className="chain" style={{ right: 20 }} />
                      <div className="board">
                        <div className="flip">
                          <div className="face front">FOR SALE</div>
                          <div className="face back">SOLD!</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
        <MarketingFooter />
      </div>
    </>
  );
}
