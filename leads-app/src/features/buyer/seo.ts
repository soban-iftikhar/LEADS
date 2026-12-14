import type { PropertyDetail } from "./types";

const MAX_TITLE = 60;

export function propertyTitle(p: Pick<PropertyDetail, "h1" | "title">): string {
  const full = `${p.h1} | LEADS`;
  return full.length <= MAX_TITLE ? full : `${p.title} | LEADS`;
}

export function propertyDescription(p: Pick<PropertyDetail, "priceText" | "sizeText" | "bedrooms" | "locality" | "city">): string {
  const beds = p.bedrooms ? `${p.bedrooms} bed` : "";
  const facts = [p.priceText, p.sizeText, beds].filter(Boolean).join(", ");
  return `${facts} in ${p.locality.name}, ${p.city.name}. Photos, location and the seller's contact on LEADS.`;
}

/** Sold pages leave the index after 30 days; until then they can still lead a buyer to similar homes. */
export function soldLongAgo(p: Pick<PropertyDetail, "status" | "soldAt">, now = new Date()): boolean {
  return p.status === "SOLD" && !!p.soldAt && now.getTime() - new Date(p.soldAt).getTime() > 30 * 86_400_000;
}

/** RealEstateListing and the same breadcrumb the page shows. Only facts from the listing. */
export function propertyLd(p: PropertyDetail, origin: string) {
  const url = `${origin}/property/${p.slug}`;
  const crumbs = [
    { name: "Home", item: `${origin}/?city=${p.city.slug}` },
    { name: p.categoryLabel, item: `${origin}/${p.city.slug}?type=${p.category}` },
    { name: p.h1, item: url },
  ];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "RealEstateListing",
        name: p.h1,
        url,
        ...(p.description ? { description: p.description } : {}),
        ...(p.publishedAt ? { datePosted: p.publishedAt } : {}),
        image: p.images.map((i) => i.url),
        offers: { "@type": "Offer", price: p.price, priceCurrency: "PKR", availability: `https://schema.org/${p.status === "LIVE" ? "InStock" : p.status === "SOLD" ? "SoldOut" : "OutOfStock"}` },
        address: { "@type": "PostalAddress", streetAddress: p.address, addressLocality: p.city.name, addressCountry: "PK" },
        // an area centre is not the property's position, so it is left out
        ...(p.exactPin ? { geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } } : {}),
      },
      { "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })) },
    ],
  };
}
