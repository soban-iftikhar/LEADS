/** One question of Website > Buyer site > Questions. The accordion and the FAQPage JSON-LD read the same list. */
export type Faq = { topic: string; q: string; a: string };

export function faqLd(faqs: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
