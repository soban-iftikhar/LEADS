// Structured data for the landing page (the copy itself lives in src/lib/site/content.ts).

const ORIGIN = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/** `cities`: active regions from the config table. */
export function orgJsonLd(cities: string[], name = "LEADS") {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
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

/** `list`: the FAQ as shown on the page (Admin > Website > Homepage, cities filled in). */
export function faqJsonLd(list: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: list.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
