import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchView, searchMetadata } from "@/features/buyer/components/SearchView";
import { parseFilters } from "@/features/buyer/query";
import { cityBySlug } from "@/server/modules/buyer/catalog";

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const city = await cityBySlug((await params).city);
  const raw = await searchParams;
  return city ? searchMetadata(city, parseFilters(raw), Object.keys(raw)) : {};
}

export default async function CityPage({ params, searchParams }: Props) {
  const city = await cityBySlug((await params).city);
  if (!city) notFound();
  return <SearchView city={city} filters={parseFilters(await searchParams)} />;
}
