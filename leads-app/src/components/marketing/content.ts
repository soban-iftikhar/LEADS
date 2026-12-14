import { siteOrigin } from "@/lib/sites";

// Structured data of the seller site. Its texts are in lib/site-content.

const ORIGIN = siteOrigin("sell");

/** `cities`: active regions from the config table. */
export function orgJsonLd(cities: string[]) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "LEADS",
    url: ORIGIN,
    logo: `${ORIGIN}/icon.svg`,
    areaServed: cities,
    address: { "@type": "PostalAddress", addressLocality: "Islamabad", addressCountry: "PK" },
  };
}

/** `cities`: active regions from the config table. */
export function serviceJsonLd(cities: string[]) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Buyer leads for property sellers",
    serviceType: "Real estate lead generation",
    provider: { "@type": "Organization", name: "LEADS" },
    areaServed: cities.map((name) => ({ "@type": "City", name })),
    description: "We message people who might buy your house or plot and send you only the ones who reply yes. Undelivered leads are refunded after 60 days.",
  };
}

export function faqJsonLd(questions: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
