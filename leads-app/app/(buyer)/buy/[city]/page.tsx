import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Breadcrumb, Pagination } from "@/features/buyer/components/Blocks";
import { ListingCard } from "@/features/buyer/components/ListingCard";
import { MapSplitLazy } from "@/features/buyer/components/MapSplitLazy";
import { FilterButton, SortSelect } from "@/features/buyer/components/SearchControls";
import { CATEGORIES, categoryBySlug, kindBySlug } from "@/features/buyer/catalog";
import { priceShort } from "@/features/buyer/format";
import { APPROVALS, FLAGS, FURNISHING, PAPERS, parseArea, parseFilters, radiusText, searchHref, type Filters } from "@/features/buyer/query";
import { cityAreas, cityBySlug, cityCounts, searchListings } from "@/server/modules/buyer/catalog";

type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function what(f: Filters): string {
  const k = kindBySlug(f.kind);
  if (k) return k.kind.plural;
  const c = categoryBySlug(f.type);
  return c ? `${c.label} properties` : "Properties";
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const city = await cityBySlug((await params).city);
  if (!city) return {};
  const f = parseFilters(await searchParams);
  const canonical = searchHref(city.slug, { type: f.type, kind: f.kind, area: f.area.length === 1 ? f.area : [] });
  // filtered variations beyond group, type and one area are not indexed: they would be near-duplicates
  const extra = Object.keys(await searchParams).some((k) => !["type", "kind", "area", "page"].includes(k)) || f.area.length > 1;
  return {
    title: `${what(f)} for sale in ${city.name}`,
    description: `${what(f)} for sale in ${city.name}, each one visited by our team with the papers seen. Compare prices per marla and contact sellers directly.`,
    alternates: { canonical },
    robots: extra ? { index: false, follow: true } : undefined,
  };
}

/** Search results with filters in the URL, list or map (DESIGN_GUIDE 6). */
export default async function SearchPage({ params, searchParams }: Props) {
  const city = await cityBySlug((await params).city);
  if (!city) notFound();
  const f = parseFilters(await searchParams);
  const [res, counts, areas] = await Promise.all([searchListings(city, f), cityCounts(city.id), cityAreas(city.id)]);
  const cat = categoryBySlug(f.type);
  const counted = counts.find((c) => c.slug === f.type);
  const map = f.view === "map";
  const total = counts.reduce((s, c) => s + c.count, 0);

  // removable chips for every active filter
  const without = (p: Partial<Filters>) => searchHref(city.slug, { ...f, ...p, page: 1 });
  const areaName = (slug: string) => areas.find((a) => a.slug === slug)?.name ?? slug;
  const active: { label: string; href: string }[] = [
    ...f.area.map((a) => ({ label: areaName(a), href: without({ area: f.area.filter((x) => x !== a) }) })),
    ...(f.min || f.max ? [{ label: `${f.min ? priceShort(f.min) : "Any"} – ${f.max ? priceShort(f.max) : "Any"}`, href: without({ min: undefined, max: undefined }) }] : []),
    ...(f.size_min || f.size_max ? [{ label: `${f.size_min ?? "Any"} – ${f.size_max ?? "Any"} ${f.unit ?? "marla"}`, href: without({ size_min: undefined, size_max: undefined }) }] : []),
    ...(f.beds ? [{ label: `${f.beds}${f.beds >= 5 ? "+" : ""} beds`, href: without({ beds: undefined }) }] : []),
    ...(f.baths ? [{ label: `${f.baths}${f.baths >= 4 ? "+" : ""} baths`, href: without({ baths: undefined }) }] : []),
    ...f.papers.map((p) => ({ label: PAPERS[p], href: without({ papers: f.papers.filter((x) => x !== p) }) })),
    ...f.approved.map((p) => ({ label: APPROVALS[p], href: without({ approved: f.approved.filter((x) => x !== p) }) })),
    ...f.flags.map((p) => ({ label: FLAGS[p], href: without({ flags: f.flags.filter((x) => x !== p) }) })),
    ...f.furnished.map((p) => ({ label: FURNISHING[p], href: without({ furnished: f.furnished.filter((x) => x !== p) }) })),
    ...(f.possession ? [{ label: "Possession ready", href: without({ possession: undefined }) }] : []),
    ...(f.inst ? [{ label: "Installments", href: without({ inst: undefined }) }] : []),
    ...(f.within ? [{ label: (() => { const a = parseArea(f.within); return a?.kind === "circle" ? `Within ${radiusText(a.metres)}` : "Drawn area"; })(), href: without({ within: undefined }) }] : []),
  ];

  return (
    <div className="b-wrap b-pane">
      <Breadcrumb items={[{ name: "Home", href: `/buy?city=${city.slug}` }, ...(cat ? [{ name: cat.label, href: searchHref(city.slug, { type: cat.slug }) }] : []), { name: `${what(f)} in ${city.name}` }]} />
      <header className="b-shead">
        <h1>
          {res.total} {what(f).toLowerCase()} for sale in {city.name}
        </h1>
        <nav className="b-chips scroll" aria-label="Property groups">
          <Link href={searchHref(city.slug, { ...f, type: undefined, kind: undefined, page: 1 })} className={`b-chip${!f.type ? " on" : ""}`} aria-current={!f.type ? "true" : undefined}>
            All <span className="n">{total}</span>
          </Link>
          {CATEGORIES.map((c) => {
            const n = counts.find((x) => x.slug === c.slug)?.count ?? 0;
            const on = f.type === c.slug;
            return (
              <Link key={c.slug} href={searchHref(city.slug, { ...f, type: c.slug, kind: undefined, page: 1 })} className={`b-chip${on ? " on" : ""}`} aria-current={on ? "true" : undefined}>
                {c.label} <span className="n">{n}</span>
              </Link>
            );
          })}
        </nav>
        {cat && counted && (
          <nav className="b-chips scroll" aria-label={`${cat.label} types`}>
            {counted.kinds.map((k) => {
              const on = f.kind === k.slug;
              return (
                <Link key={k.slug} href={searchHref(city.slug, { ...f, kind: on ? undefined : k.slug, page: 1 })} className={`b-chip${on ? " on" : ""}`} aria-current={on ? "true" : undefined}>
                  {k.plural} <span className="n">{k.count}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <div className="b-bar">
        <div className="left">
          <FilterButton city={city.slug} filters={f} areas={areas} />
          {active.map((a) => (
            <Link key={a.label} href={a.href} className="b-chip" aria-label={`Remove filter ${a.label}`}>
              {a.label}
              <Icon name="x" size={12} strokeWidth={3} />
            </Link>
          ))}
          {active.length > 1 && (
            <Link href={searchHref(city.slug, { type: f.type, kind: f.kind, view: f.view, sort: f.sort })} className="b-lnk">
              Clear all
            </Link>
          )}
        </div>
        <div className="right">
          <SortSelect city={city.slug} filters={f} />
          <nav className="b-toggle" aria-label="View">
            <Link href={searchHref(city.slug, { ...f, view: undefined, within: undefined })} aria-current={!map ? "true" : undefined}>
              <Icon name="list" size={15} />
              List
            </Link>
            <Link href={searchHref(city.slug, { ...f, view: "map", page: 1 })} aria-current={map ? "true" : undefined}>
              <Icon name="map" size={15} />
              Map
            </Link>
          </nav>
        </div>
      </div>

      <div className="b-results">
        {map ? (
          <MapSplitLazy city={city.slug} filters={f} items={res.items} points={res.points ?? []} />
        ) : res.items.length ? (
          <div className="b-grid">
            {res.items.map((c, i) => (
              <ListingCard key={c.id} c={c} priority={i < 4} />
            ))}
          </div>
        ) : (
          <div className="b-empty">
            <b>No checked listings match. Try removing a filter.</b>
            <Link href={searchHref(city.slug, { type: f.type })} className="b-btn k sm">
              Reset filters
            </Link>
          </div>
        )}
        <Pagination page={res.page} pages={res.pages} hrefFor={(n) => searchHref(city.slug, { ...f, page: n })} />
      </div>
    </div>
  );
}
