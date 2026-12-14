// Shapes the buyer-site server code hands to pages and client components. No seller phone or
// email ever appears here: those are only returned by POST /api/buyer/contact after the session check.
import type { CategorySlug } from "./catalog";

export type City = { id: string; name: string; slug: string };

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
  /** 3 or 4 short facts: "10 Marla", "5 beds", "6 baths", "Corner" */
  features: { icon: "size" | "bed" | "bath" | "flag" | "doc" | "floor"; text: string }[];
  lat: number | null;
  lng: number | null;
};

export type KindCount = { slug: string; label: string; plural: string; count: number };
export type CategoryCount = { slug: CategorySlug; label: string; title: string; sub: string; count: number; kinds: KindCount[] };

/** Header menus: per group, per type, per city. */
export type NavData = {
  cities: City[];
  categories: (Omit<CategoryCount, "kinds"> & { kinds: (KindCount & { byCity: { city: City; count: number }[] })[] })[];
};

export type FooterData = {
  cities: { city: City; categories: CategoryCount[]; areas: { name: string; slug: string; count: number }[] }[];
  social: { name: string; href: string }[];
};

export type DetailRow = { label: string; value: string };
export type DetailGroup = { title: string; rows: DetailRow[] };
export type FeatureGroup = { title: string; items: string[] };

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
  papers: string | null;
  address: string;
  locality: { name: string; slug: string };
  city: City;
  lat: number | null;
  lng: number | null;
  /** false when the pin is the centre of the area, because the seller set no exact spot */
  exactPin: boolean;
  images: { url: string; alt: string }[];
  chips: string[];
  details: DetailGroup[];
  features: FeatureGroup[];
  payment: DetailRow[];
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

export type NearbyCategory = "banks" | "bus-stops" | "hospitals" | "markets" | "masjids" | "parks" | "pharmacies" | "schools";
export type NearbyPlace = { id: string; name: string; sub: string; lat: number; lng: number; metres: number };
