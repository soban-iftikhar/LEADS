// Shapes the buyer-site server code hands to pages and client components. No seller phone or
// email ever appears here: those are only returned by POST /api/buyer/contact after the session check.
import type { CategorySlug } from "./catalog";

export type City = { id: string; name: string; slug: string };

export type Fact = { icon: "type" | "size" | "bed" | "bath" | "rate"; text: string };

/** A listing as a card, a map pin or a similar-homes item. */
export type CardListing = {
  id: string;
  slug: string;
  href: string;
  title: string;
  price: number;
  priceText: string;
  priceShort: string;
  /** "49.0 Lac / marla" or null */
  perUnit: string | null;
  kind: string;
  kindLabel: string;
  category: CategorySlug;
  locality: string;
  city: string;
  image: string | null;
  /** The first few photos, for the card's slider; `image` is the first. */
  images: string[];
  /** Three facts, the same three for every listing of a type: homes size, beds, baths; commercial type, size, washrooms; plots type, size, price per marla. */
  facts: Fact[];
  lat: number | null;
  lng: number | null;
};

export type KindCount = { slug: string; label: string; plural: string; count: number };
/** A property type (DR-57) with its live listings. */
export type TypeCount = KindCount;
export type CategoryCount = { slug: CategorySlug; label: string; title: string; sub: string; count: number; kinds: KindCount[]; types: TypeCount[] };

type ByCity = { byCity: { city: City; count: number }[] };
/** Header menus: per group, per property type, counted per city (the city switch picks one). */
export type NavData = {
  cities: City[];
  categories: (Omit<CategoryCount, "kinds" | "types"> & { kinds: (KindCount & ByCity)[]; types: (TypeCount & ByCity)[] })[];
};

export type FooterData = {
  /** `areas`: top-level areas with live listings. `popular`: every top-level area, busiest first, for the quick searches. */
  cities: { city: City; categories: CategoryCount[]; areas: { name: string; slug: string; count: number }[]; popular: { name: string; slug: string }[] }[];
  social: { name: string; href: string }[];
  contact: { phone: string; whatsapp: string; email: string; office: string; hours: string };
};

export type DetailRow = { label: string; value: string };

/** Uploaded for buyers to see: a video, or a floor plan, brochure or payment plan. Never ownership papers. */
export type PublicFile = { id: string; title: string; url: string };

/** One area in the nested location filter, with how many live listings it and its sub-areas hold. */
export type AreaNode = { slug: string; name: string; aliases: string[]; count: number; children: Omit<AreaNode, "children">[] };

export type Benchmark = {
  area: string;
  kindPlural: string;
  medianLac: number;
  p25Lac: number;
  p75Lac: number;
  thisLac: number;
  diffPct: number;
  samples: number;
};

export type PropertyDetail = {
  id: string;
  slug: string;
  ref: string;
  status: "LIVE" | "SOLD" | "PAUSED";
  soldAt: string | null;
  title: string;
  h1: string;
  description: string;
  category: CategorySlug;
  categoryLabel: string;
  kind: string;
  kindLabel: string;
  kindPlural: string;
  price: number;
  priceText: string;
  perUnit: string | null;
  sizeText: string;
  sizeLong: string;
  address: string;
  locality: { name: string; slug: string };
  city: City;
  lat: number | null;
  lng: number | null;
  /** false when the pin is the centre of the area, because the seller set no exact spot */
  exactPin: boolean;
  images: { url: string; alt: string }[];
  videos: PublicFile[];
  documents: PublicFile[];
  /** Facts of the contact card: type, size, and beds and baths when the seller gave them. */
  specs: Fact[];
  /** The listing form's fields, in its order. */
  details: DetailRow[];
  features: string[];
  benchmark: Benchmark | null;
  seller: { kind: "OWNER" | "AGENT" | "AGENCY"; name: string; initials: string };
  bedrooms: number | null;
  publishedAt: string | null;
  updatedAt: string;
};

export type BuyerState = {
  signedIn: boolean;
  verified: boolean;
  name: string | null;
  phoneMasked: string | null;
  saved: string[];
};

export type ContactKind = "number" | "whatsapp" | "email";
export type ContactReveal = { phone: string; phoneLocal: string; whatsapp: string; email: string | null };

export const NEARBY_KEYS = ["banks", "bus-stops", "hospitals", "markets", "masjids", "parks", "pharmacies", "schools"] as const;
export type NearbyCategory = (typeof NEARBY_KEYS)[number];
export type NearbyPlace = { id: string; name: string; sub: string; lat: number; lng: number; metres: number };
/** A place picked in the map search. */
export type FoundPlace = Omit<NearbyPlace, "metres">;

export type BlogCard = { slug: string; href: string; title: string; excerpt: string; category: string; author: string; cover: string | null; coverAlt: string; date: string; minutes: number };
/** `body` is clean HTML (lib/rich-text). */
export type BlogArticle = BlogCard & { body: string; seoTitle: string; keywords: string[]; cta: { title: string; href: string; text: string } | null; publishedAt: string; updatedAt: string };
