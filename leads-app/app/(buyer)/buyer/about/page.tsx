import type { Metadata } from "next";
import Link from "next/link";
import { DarkBand, JsonLd, Kpis, SectionHead, TrustStrip } from "@/features/buyer/components/Blocks";
import { FaqSection } from "@/features/buyer/components/FaqSection";
import { FAQS, faqLd } from "@/features/buyer/faq";
import { searchHref } from "@/features/buyer/query";
import { buyerCities, siteTotals } from "@/server/modules/buyer/catalog";

// the numbers come from live listings
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About us and FAQs",
  description: "How LEADS checks every property before buyers see it, and answers to what buyers ask most.",
  alternates: { canonical: "/about" },
};

const STEPS = [
  { title: "The seller lists it", text: "An owner, agent or agency adds the property with photos, size, price and papers." },
  { title: "We visit", text: "Our field team goes to the address and compares the property with the listing." },
  { title: "We see the papers", text: "Registry, transfer letter, allotment letter or file, checked with the seller." },
  { title: "It goes live", text: "The price is set against the area, and buyers can contact the seller directly." },
];

export default async function AboutPage() {
  const [cities, totals] = await Promise.all([buyerCities(), siteTotals()]);
  return (
    <div className="b-wrap b-pane">
      <JsonLd data={faqLd(FAQS)} />
      <section className="b-intro">
        <div className="left">
          <span className="b-eyebrow">
            <i />
            About LEADS
          </span>
          <h1 className="b-title">
            We check the property, so buyers in {cities.map((c) => c.name).join(" and ")} <span className="b-hl">don&apos;t have to guess.</span>
          </h1>
        </div>
        <p className="b-lead">Too many listings are sold, priced wrong or not where they say they are. We visit each property and see its papers before it goes live, then put you in touch with the seller.</p>
      </section>
      <Kpis
        items={[
          { value: String(totals.listings), label: "Checked listings" },
          { value: String(totals.areas), label: "Areas covered" },
          { value: String(totals.cities), label: totals.cities === 1 ? "City" : "Cities" },
          { value: "PKR 0", label: "Fee for buyers" },
        ]}
      />
      <section className="b-sec" aria-labelledby="checks">
        <SectionHead id="checks" title="How a listing gets checked" />
        <div className="b-steps">
          {STEPS.map((s, i) => (
            <div key={s.title} className="b-step">
              <em>{i + 1}</em>
              <b>{s.title}</b>
              <span>{s.text}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="b-sec" aria-labelledby="promise">
        <SectionHead id="promise" title="What we promise buyers" />
        <TrustStrip label="Our promise" />
      </section>
      <FaqSection />
      <DarkBand
        title="Ready to look at checked homes?"
        text="Search by area, marla, budget and papers. It is free."
        action={
          <Link href={cities[0] ? searchHref(cities[0].slug) : "/"} className="b-btn y lg">
            Browse properties
          </Link>
        }
      />
    </div>
  );
}
