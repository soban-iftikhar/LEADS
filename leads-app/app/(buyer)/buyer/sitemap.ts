import type { MetadataRoute } from "next";
import { entryPath } from "@/features/buyer/catalog";
import { siteOrigin } from "@/lib/sites";
import { livePostSlugs } from "@/server/modules/buyer/blog";
import { buyerCities, cityCounts, liveSlugs } from "@/server/modules/buyer/catalog";

// built per request: sold and paused listings drop out at once
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteOrigin("buyer");
  const [cities, listings, posts] = await Promise.all([buyerCities(), liveSlugs(), livePostSlugs()]);
  const search = await Promise.all(
    cities.map(async (c) => {
      const groups = (await cityCounts(c.id)).filter((g) => g.count > 0); // empty result pages are not worth indexing
      return [
        `/${c.slug}`,
        ...groups.flatMap((g) => [entryPath(c.slug, { type: g.slug }), ...g.kinds.filter((k) => k.count > 0).map((k) => entryPath(c.slug, { type: g.slug, kind: k.slug }))]),
      ];
    }),
  );
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    ...search.flat().map((p) => ({ url: `${base}${p}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...listings.map((l) => ({ url: `${base}/property/${l.slug}`, lastModified: l.updatedAt, priority: 0.7 })),
    { url: `${base}/blog`, changeFrequency: "weekly", priority: 0.6 },
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.updatedAt, priority: 0.5 })),
    { url: `${base}/about`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/terms`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/contact`, changeFrequency: "monthly", priority: 0.4 },
  ];
}
