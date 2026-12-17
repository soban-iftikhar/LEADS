import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Breadcrumb, Pagination } from "@/features/buyer/components/Blocks";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { SearchMapLazy } from "@/features/buyer/components/SearchMapLazy";
import { FilterButton, FilterSidebar, SortSelect } from "@/features/buyer/components/SearchControls";
import { categoryBySlug, entryPath, kindBySlug } from "@/features/buyer/catalog";
import { propertyType } from "@/lib/property-types";
import { priceShort } from "@/features/buyer/format";
import { UNITS, parseArea, radiusText, searchHref, type Filters } from "@/features/buyer/query";
import type { City } from "@/features/buyer/types";
import { fill } from "@/lib/site-content/fields";
import { siteContent } from "@/server/modules/site/content";
import { buyerCities, cityAreas, cityCounts, searchListings } from "@/server/modules/buyer/catalog";

function what(f: Filters): string {
  const t = propertyType(f.sub);
  if (t) return t.plural;
  const k = kindBySlug(f.kind);
  if (k) return k.kind.plural;
  const c = categoryBySlug(f.type);
  return c ? c.title : "Properties";
}

/**
 * One canonical address per group or type (/islamabad/houses), with or without one area; the same
 * search written as a query points there. Deeper filters are near-duplicates and are not indexed.
 */
export async function searchMetadata(city: City, f: Filters, keys: string[]): Promise<Metadata> {
  const { seo } = await siteContent("listings");
  const facts = { what: what(f), city: city.name };
  const extra = keys.some((k) => !["type", "kind", "area", "page"].includes(k)) || f.area.length > 1;
  const area = f.area.length === 1 ? `?area=${f.area[0]}` : "";
  return {
    title: fill(seo.title, facts),
    description: fill(seo.description, facts),
    alternates: { canonical: `${entryPath(city.slug, f)}${area}` },
    robots: extra ? { index: false, follow: true } : undefined,
  };
}

/** Search results with the filters beside them, as a list or on a map (DESIGN_GUIDE 6). The filters live in the URL. */
export async function SearchView({ city, filters: f }: { city: City; filters: Filters }) {
  const [{ results }, res, counts, areas, cities] = await Promise.all([siteContent("listings"), searchListings(city, f), cityCounts(city.id), cityAreas(city.id), buyerCities()]);
  const cat = categoryBySlug(f.type);
  const map = f.view === "map";
  const controls = { city, cities, filters: f, areas, counts };

  // removable chips for every active filter
  const without = (p: Partial<Filters>) => searchHref(city.slug, { ...f, ...p, page: 1 });
  const areaName = (slug: string) => areas.flatMap((a) => [a, ...a.children]).find((a) => a.slug === slug)?.name ?? slug;
  const active: { label: string; href: string }[] = [
    ...f.area.map((a) => ({ label: areaName(a), href: without({ area: f.area.filter((x) => x !== a) }) })),
    ...(f.min || f.max ? [{ label: `${f.min ? priceShort(f.min) : "Any"} – ${f.max ? priceShort(f.max) : "Any"}`, href: without({ min: undefined, max: undefined }) }] : []),
    ...(f.size_min || f.size_max ? [{ label: `${f.size_min ?? "Any"} – ${f.size_max ?? "Any"} ${UNITS[f.unit ?? "marla"]}`, href: without({ size_min: undefined, size_max: undefined }) }] : []),
    ...(f.beds ? [{ label: `${f.beds}${f.beds >= 5 ? "+" : ""} beds`, href: without({ beds: undefined }) }] : []),
    ...(f.baths ? [{ label: `${f.baths}${f.baths >= 5 ? "+" : ""} baths`, href: without({ baths: undefined }) }] : []),
    ...(f.within ? [{ label: (() => { const a = parseArea(f.within); return a?.kind === "circle" ? `Within ${radiusText(a.metres)}` : "Drawn area"; })(), href: without({ within: undefined }) }] : []),
  ];

  return (
    <div className="b-wrap b-pane">
      <Breadcrumb items={[{ name: "Home", href: `/?city=${city.slug}` }, ...(cat ? [{ name: cat.label, href: searchHref(city.slug, { type: cat.slug }) }] : []), { name: `${what(f)} in ${city.name}` }]} />
      <header className="b-shead">
        <h1>{fill(results.title, { count: res.total, what: what(f).toLowerCase(), city: city.name })}</h1>
        <div className="b-row">
          <FilterButton {...controls} />
          <SortSelect city={city.slug} filters={f} />
          <nav className="b-toggle" aria-label="View">
            <Link href={searchHref(city.slug, { ...f, view: undefined })} scroll={false} aria-current={!map ? "true" : undefined}>
              <Icon name="list" size={15} />
              List
            </Link>
            <Link href={searchHref(city.slug, { ...f, view: "map", page: 1 })} scroll={false} aria-current={map ? "true" : undefined}>
              <Icon name="map" size={15} />
              Map
            </Link>
          </nav>
        </div>
      </header>

      <div className="b-search">
        <FilterSidebar {...controls} />
        <div className="b-results">
          {active.length > 0 && (
            <div className="b-chips">
              {active.map((a) => (
                <Link key={a.label} href={a.href} scroll={false} className="b-chip" aria-label={`Remove filter ${a.label}`}>
                  {a.label}
                  <Icon name="x" size={12} strokeWidth={3} />
                </Link>
              ))}
            </div>
          )}
          {map && <SearchMapLazy city={city.slug} filters={f} points={res.points ?? []} />}
          {res.items.length ? (
            <div className="b-grid">
              {res.items.map((c, i) => (
                <ListingCard key={c.id} c={c} priority={!map && i < 3} />
              ))}
            </div>
          ) : (
            <div className="b-empty">
              <b>{results.empty}</b>
              <Link href={searchHref(city.slug, { type: f.type, view: f.view })} className="b-btn k sm">
                {results.reset}
              </Link>
            </div>
          )}
          <Pagination page={res.page} pages={res.pages} hrefFor={(n) => searchHref(city.slug, { ...f, page: n })} />
        </div>
      </div>
    </div>
  );
}
