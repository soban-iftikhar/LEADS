import { z } from "zod";

/**
 * Website content edited from Admin > Website and stored in config.app_settings. Shared by the
 * admin forms (validation) and the public pages (rendering). Every value has a default equal to
 * the copy the site launched with, so an empty or broken setting never blanks the homepage.
 */

const text = (max: number) => z.string().trim().max(max);
const req = (max: number, msg = "This is needed") => z.string().trim().min(1, msg).max(max);
const url = z.union([z.literal(""), z.url("Enter a full link, starting with https://").max(400)]);
const href = z.string().trim().max(200).regex(/^(\/|#|https:\/\/)/, "Start with /, # or https://");

export const brandingSchema = z.object({
  siteName: req(40),
  tagline: text(120),
  logoUrl: url,
  copyright: text(120),
});
export type Branding = z.infer<typeof brandingSchema>;

export const contactSchema = z.object({
  email: z.union([z.literal(""), z.email("Enter a valid email").max(120)]),
  phone: text(30),
  whatsapp: text(30),
  address: text(200),
  hours: text(80),
  facebook: url,
  instagram: url,
  linkedin: url,
  youtube: url,
  x: url,
});
export type Contact = z.infer<typeof contactSchema>;

export const HOME_SECTIONS = [
  { key: "pain", label: "The problem (missed calls)" },
  { key: "how", label: "How it works" },
  { key: "lead", label: "What you get with each lead" },
  { key: "promise", label: "Our promise" },
  { key: "pricing", label: "Pricing" },
  { key: "agencies", label: "For agencies" },
  { key: "faq", label: "FAQ" },
  { key: "end", label: "Closing call to action" },
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number]["key"];

export const homepageSchema = z.object({
  seoTitle: req(70),
  seoDescription: req(170),
  heroChip: text(40),
  headline: req(80),
  /** One word of the headline drawn in the accent colour. */
  highlight: text(30),
  subline: req(240),
  primaryCta: req(30),
  secondaryCta: req(30),
  stats: z.array(z.object({ title: req(30), text: req(60) })).length(3),
  steps: z.array(z.object({ title: req(40), text: req(200) })).length(4),
  getList: z.array(req(80)).min(1).max(6),
  /** `{cities}` is replaced by the active cities. */
  faqs: z.array(z.object({ q: req(120), a: req(600) })).min(1).max(12),
  // every section has its own switch; one missing from a saved value stays on
  sections: z.object(Object.fromEntries(HOME_SECTIONS.map((s) => [s.key, z.boolean().default(true)])) as Record<HomeSection, z.ZodDefault<z.ZodBoolean>>),
});
export type Homepage = z.infer<typeof homepageSchema>;

export const DEFAULT_BRANDING: Branding = {
  siteName: "LEADS",
  tagline: "Buyers for your property.",
  logoUrl: "",
  copyright: "© 2026 LEADS · Islamabad, Pakistan",
};

export const DEFAULT_CONTACT: Contact = { email: "", phone: "", whatsapp: "", address: "Islamabad, Pakistan", hours: "", facebook: "", instagram: "", linkedin: "", youtube: "", x: "" };

export const DEFAULT_HOMEPAGE: Homepage = {
  seoTitle: "Sell your property in Islamabad and Rawalpindi | LEADS",
  seoDescription: "List your house or plot in Islamabad or Rawalpindi. LEADS messages people who might buy it and sends you the ones who reply yes. Pay for real buyers, not ads.",
  heroChip: "Islamabad & Rawalpindi",
  headline: "We find the buyers. You close the deal.",
  highlight: "buyers.",
  subline: "List your house or plot. We message people who might buy it, and send you only the ones who say \"yes, I'm interested.\"",
  primaryCta: "List your property",
  secondaryCta: "See pricing",
  stats: [
    { title: "Real replies", text: "Only people who said yes" },
    { title: "Yours alone", text: "Each buyer goes to one seller" },
    { title: "60 days", text: "Or money back for the gap" },
  ],
  steps: [
    { title: "Add your property", text: "Price, size, location and a few good photos. We check it before it goes live, so buyers trust it." },
    { title: "We find likely buyers", text: "People who own similar homes nearby often want to move. We pick the best matches." },
    { title: "We message them", text: "A short WhatsApp about your property. We read every reply, so you never have to." },
    { title: "You get the buyer", text: "When someone says yes, you get their name, number and what they said. Then it is your call." },
  ],
  getList: ["Their name and phone number", "Their reply, word for word", "Their budget and when they want to buy", "A bad lead? Report it and we give it back"],
  faqs: [
    { q: "What exactly is a lead?", a: "A person who got our message about your property and replied that they are interested, or filled in the form we sent them. If they did not say yes, it is not a lead." },
    { q: "Will other sellers get the same buyer?", a: "No. Each lead is sold once, to you. We never sell it again." },
    { q: "What if you do not bring all my leads?", a: "Your package runs for 60 days. Whatever we could not deliver in that time comes back to you as money." },
    { q: "What if a lead is fake or useless?", a: "Report it from your inbox. If we agree, that lead goes back into your package." },
    { q: "Why do you check my listing first?", a: "People only reply to listings that look real. A complete listing with good photos gets you more yeses." },
    { q: "Which areas do you cover?", a: "{cities} for now." },
  ],
  sections: { pain: true, how: true, lead: true, promise: true, pricing: true, agencies: true, faq: true, end: true },
};

/** FAQ answers with {cities} filled in ("Islamabad and Rawalpindi"). */
export function faqsFor(home: Homepage, cities: string[]): { q: string; a: string }[] {
  const names = cities.length ? cities.join(" and ") : "Our launch cities";
  return home.faqs.map((f) => ({ q: f.q, a: f.a.replaceAll("{cities}", names) }));
}

/** Social links that are set, in a fixed order. */
export function socialLinks(c: Contact): { label: string; href: string }[] {
  const all: [string, string][] = [["Facebook", c.facebook], ["Instagram", c.instagram], ["LinkedIn", c.linkedin], ["YouTube", c.youtube], ["X", c.x]];
  return all.filter(([, h]) => h).map(([label, h]) => ({ label, href: h }));
}

// ---------------------------------------------------------------- pages

/** First URL segments the site already uses; a page can't take them. */
export const RESERVED_SLUGS = new Set([
  "admin", "api", "login", "signup", "dashboard", "listings", "leads", "notifications", "packages", "settings", "checkout",
  "forgot-password", "reset-password", "verify-phone", "sell", "dev", "_next", "icon.svg", "favicon.ico", "robots.txt", "sitemap.xml",
]);

export const pageSchema = z.object({
  id: z.uuid().optional(),
  title: req(100, "Page title is needed"),
  slug: z.string().trim().toLowerCase().min(2, "Web address is needed").max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use small letters, numbers and dashes")
    .refine((s) => !RESERVED_SLUGS.has(s), "That address is used by the site"),
  body: z.string().max(60_000),
  status: z.enum(["published", "draft"]),
  footer: z.enum(["yes", "no"]),
  seoTitle: text(70),
  seoDescription: text(170),
});
export type PageForm = z.infer<typeof pageSchema>;

export { href as hrefSchema };
