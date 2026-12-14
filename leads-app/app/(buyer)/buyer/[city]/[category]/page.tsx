import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { entryOf, entryPath } from "@/features/buyer/catalog";
import { SearchView, searchMetadata } from "@/features/buyer/components/SearchView";
import { parseFilters } from "@/features/buyer/query";
import { cityBySlug } from "@/server/modules/buyer/catalog";

type Props = { params: Promise<{ city: string; category: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load({ params, searchParams }: Props) {
  const p = await params;
  const [city, raw] = [await cityBySlug(p.city), await searchParams];
  const entry = entryOf(p.category);
  if (!city || !entry) return null;
  return { city, entry, segment: p.category, raw, filters: { ...parseFilters(raw), ...entry } };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const x = await load(props);
  return x ? searchMetadata(x.city, x.filters, Object.keys(x.raw)) : {};
}

/** /islamabad/houses, /rawalpindi/land: the search page with a readable address for search engines. */
export default async function CategoryPage(props: Props) {
  const x = await load(props);
  if (!x) notFound();
  const path = entryPath(x.city.slug, x.entry);
  if (path !== `/${x.city.slug}/${x.segment}`) permanentRedirect(path); // /islamabad/house -> /islamabad/houses
  return <SearchView city={x.city} filters={x.filters} />;
}
