// The About page's questions. The accordion and the FAQPage JSON-LD read this same list.

export type FaqTopic = "Buying" | "Checks" | "Account";
export type Faq = { topic: FaqTopic; q: string; a: string };

export const FAQ_TOPICS: FaqTopic[] = ["Buying", "Checks", "Account"];

export const FAQS: Faq[] = [
  { topic: "Buying", q: "Do buyers pay anything?", a: "No. Searching, seeing a seller's number and booking a visit are free. LEADS does not take a commission from buyers. Sellers pay us for their listing packages." },
  { topic: "Buying", q: "Do I talk to LEADS or to the seller?", a: "To the seller. Show number, WhatsApp and Email connect you directly to the owner, agent or agency who listed the property." },
  { topic: "Buying", q: "How do I book a visit?", a: "Open the property and press Schedule a Visit. Pick one of the next 7 days and a time. The seller gets your request and confirms it with you." },
  { topic: "Buying", q: "Should I pay token money before visiting?", a: "No. Visit the property and see the original papers first. If a seller asks for money before that, file a complaint and we will look into it." },
  { topic: "Checks", q: "What does “Checked” mean?", a: "Our team visited the property and saw its papers before the listing went live. It is not a legal opinion: before you pay, verify the papers yourself at the CDA, RDA, registrar or society office." },
  { topic: "Checks", q: "Which papers do you look at?", a: "The registry and intiqal, the transfer letter or the allotment letter. For a plot file we look at the file itself. The Details tab shows which one the seller has." },
  { topic: "Checks", q: "Where does the price comparison come from?", a: "From asking prices per marla in the same area over the last 90 days. When there is not enough data for an area, we leave the comparison out." },
  { topic: "Checks", q: "A listing is wrong or already sold. What can I do?", a: "File a complaint on the Contact page with the listing number. You get a reference straight away, and we pause or remove listings that turn out to be wrong." },
  { topic: "Account", q: "Why do you verify my phone?", a: "So sellers only hear from real buyers. You enter a code we send on WhatsApp once, and after that every contact button works." },
  { topic: "Account", q: "Who can see my number?", a: "Only the seller you contact or ask for a visit." },
  { topic: "Account", q: "Where are the homes I saved?", a: "Press the heart at the top of any page. Saved homes are kept with your phone number, so they are there on your other devices too." },
];

export function faqLd(faqs: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
