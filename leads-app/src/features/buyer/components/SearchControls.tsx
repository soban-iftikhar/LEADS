"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { alpha, categoryBySlug, kindBySlug, nested, soldBySqft } from "../catalog";
import { priceLong } from "../format";
import { SORT_LABELS, SORTS, UNITS, activeCount, hasRooms, searchHref, type Filters, type Sort } from "../query";
import type { AreaNode, CategoryCount, City } from "../types";
import { useFocusTrap } from "./useFocusTrap";

const PRICES = [2_500_000, 5_000_000, 7_500_000, 10_000_000, 15_000_000, 20_000_000, 30_000_000, 50_000_000, 75_000_000, 100_000_000, 200_000_000];
const SIZES: Record<keyof typeof UNITS, number[]> = { marla: [3, 5, 7, 10, 15, 20], kanal: [1, 2, 4, 8], sqft: [500, 1000, 1500, 2000, 3000, 5000], sqyd: [125, 250, 500, 1000, 2000] };

const entriesAZ = <T extends Record<string, string>>(o: T) => alpha(Object.entries(o) as [keyof T & string, string][], ([, l]) => l);

/** Sort select (options A to Z, like every list on the site). */
export function SortSelect({ city, filters }: { city: string; filters: Filters }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const options = alpha(SORTS, (s) => SORT_LABELS[s]);
  return (
    <label className="b-sel" aria-busy={pending}>
      <span className="b-sr">Sort by</span>
      <select value={filters.sort ?? "new"} onChange={(e) => start(() => router.push(searchHref(city, { ...filters, sort: e.target.value as Sort, page: 1 }), { scroll: false }))}>
        {options.map((s) => (
          <option key={s} value={s}>
            {SORT_LABELS[s]}
          </option>
        ))}
      </select>
      <Icon name="chevd" size={14} strokeWidth={2.4} />
    </label>
  );
}

type Props = { city: City; cities: City[]; filters: Filters; areas: AreaNode[]; counts: CategoryCount[] };

const NONE: Partial<Filters> = { area: [], min: undefined, max: undefined, size_min: undefined, size_max: undefined, unit: undefined, beds: undefined, baths: undefined, within: undefined };

/** Filters beside the results on a desktop, always open. */
export function FilterSidebar(props: Props) {
  return (
    <aside className="b-filters" aria-label="Filters">
      <FilterFields {...props} title={<h2>Filters</h2>} />
    </aside>
  );
}

/** The same filters on a phone or tablet, in a drawer. */
export function FilterButton(props: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useFocusTrap(box, open, close);
  const n = activeCount(props.filters);
  return (
    <>
      <button type="button" className="b-btn o2 b-filterbtn" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="sliders" size={16} strokeWidth={2.2} />
        Filters
        {n > 0 && <span className="b-tag y">{n}</span>}
      </button>
      {open && (
        <div className="b-drawer" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div ref={box} className="panel" role="dialog" aria-modal="true" aria-label="Filters">
            <div className="pb">
              <FilterFields
                {...props}
                title={
                  <span className="b-row">
                    <button type="button" className="b-ib" onClick={close} aria-label="Close filters">
                      <Icon name="x" size={16} strokeWidth={2.4} />
                    </button>
                    <h2>Filters</h2>
                  </span>
                }
              />
            </div>
            <div className="pf">
              <button type="button" className="b-btn y lg wide" onClick={close}>
                Show results
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="b-fgroup" open>
      <summary>
        {title}
        <Icon name="chevd" size={15} strokeWidth={2.4} />
      </summary>
      <div className="in">{children}</div>
    </details>
  );
}

function toggle<T extends string>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Text match on an area or one of its other names. */
const named = (a: { name: string; aliases: string[] }, t: string) => a.name.toLowerCase().includes(t) || a.aliases.some((x) => x.toLowerCase().includes(t));

/** City, then area, then sub-area. Choosing an area covers everything below it. */
function Location({ city, cities, areas, value, onChange, hrefFor }: { city: City; cities: City[]; areas: AreaNode[]; value: string[]; onChange: (v: string[]) => void; hrefFor: (c: City) => string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(areas.filter((a) => a.children.some((c) => value.includes(c.slug))).map((a) => a.slug)));
  const t = q.trim().toLowerCase();
  const shown = t ? areas.flatMap((a) => (named(a, t) ? [a] : a.children.some((c) => named(c, t)) ? [{ ...a, children: a.children.filter((c) => named(c, t)) }] : [])) : areas;

  const pickArea = (a: AreaNode) => {
    const below = new Set(a.children.map((c) => c.slug));
    // the area stands for its sub-areas, so ticking it clears them
    onChange(value.includes(a.slug) ? value.filter((v) => v !== a.slug) : [...value.filter((v) => !below.has(v)), a.slug]);
  };
  const pickSub = (a: AreaNode, slug: string) => {
    if (value.includes(a.slug)) return onChange([...value.filter((v) => v !== a.slug), slug]); // narrow the whole area to one part
    onChange(toggle(value, slug));
  };

  return (
    <>
      <nav className="b-steps5" aria-label="City">
        {cities.map((c) => (
          <Link key={c.id} href={hrefFor(c)} scroll={false} aria-current={c.id === city.id ? "true" : undefined}>
            {c.name}
          </Link>
        ))}
      </nav>
      {areas.length > 8 && (
        <label className="b-nsearch">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sector or society" aria-label="Search areas" />
        </label>
      )}
      <ul className="b-tree">
        {shown.map((a) => {
          const wide = t !== "" || open.has(a.slug);
          const chosen = value.includes(a.slug);
          const some = a.children.some((c) => value.includes(c.slug));
          return (
            <li key={a.slug}>
              <div className="row">
                <label>
                  <input
                    type="checkbox"
                    checked={chosen}
                    ref={(el) => {
                      if (el) el.indeterminate = !chosen && some;
                    }}
                    onChange={() => pickArea(a)}
                  />
                  {a.name}
                  <span className="n">{a.count}</span>
                </label>
                {a.children.length > 0 && (
                  <button type="button" aria-expanded={wide} aria-label={`Parts of ${a.name}`} onClick={() => setOpen((cur) => new Set(cur.has(a.slug) ? [...cur].filter((x) => x !== a.slug) : [...cur, a.slug]))}>
                    <Icon name="chevd" size={14} strokeWidth={2.4} />
                  </button>
                )}
              </div>
              {a.children.length > 0 && wide && (
                <ul>
                  {a.children.map((c) => (
                    <li key={c.slug} className="row">
                      <label>
                        <input type="checkbox" checked={chosen || value.includes(c.slug)} onChange={() => pickSub(a, c.slug)} />
                        {c.name}
                        <span className="n">{c.count}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="b-muted">{t ? `No area matches “${q}”.` : "No listings here yet."}</p>}
    </>
  );
}

/** The listing form's fields, and only those: type, location, price, size, beds and baths. A change applies at once. */
function FilterFields({ city, cities, filters, areas, counts, title }: Props & { title: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // the choice shows immediately; the address and the results follow
  const [f, choose] = useOptimistic(filters, (cur: Filters, p: Partial<Filters>) => ({ ...cur, ...p }));
  const set = (p: Partial<Filters>) =>
    start(() => {
      choose(p);
      router.replace(searchHref(city.slug, { ...f, ...p, page: 1 }), { scroll: false });
    });

  const type = kindBySlug(f.kind)?.kind.slug ?? categoryBySlug(f.type)?.slug;
  const unit = f.unit ?? (type && soldBySqft(type) ? "sqft" : "marla");
  const total = counts.reduce((s, c) => s + c.count, 0);

  const steps = (label: string, value: number | undefined, max: number, onChange: (v: number | undefined) => void) => (
    <div className="b-steps5" role="group" aria-label={label}>
      <button type="button" aria-pressed={!value} onClick={() => onChange(undefined)}>
        Any
      </button>
      {Array.from({ length: max }, (_, i) => i + 1).map((v) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(value === v ? undefined : v)}>
          {v === max ? `${v}+` : v}
        </button>
      ))}
    </div>
  );
  const pick = (label: string, value: number | undefined, key: "min" | "max" | "size_min" | "size_max", none: string, options: number[], text: (v: number) => string) => (
    <label className="b-fld">
      <span className="b-sr">{label}</span>
      <select className="b-in sm" value={value ?? ""} onChange={(e) => set({ ...(key.startsWith("size") ? { unit } : {}), [key]: Number(e.target.value) || undefined })}>
        <option value="">{none}</option>
        {/* a value from the address that is not one of ours is still shown */}
        {[...new Set([...options, ...(value ? [value] : [])])]
          .sort((a, b) => a - b)
          .map((v) => (
            <option key={v} value={v}>
              {text(v)}
            </option>
          ))}
      </select>
    </label>
  );
  const price = (v: number) => priceLong(v).replace("PKR ", "");
  const size = (v: number) => `${v.toLocaleString("en-US")} ${UNITS[unit]}`;

  return (
    <div aria-busy={pending} className="b-ff">
      <div className="top">
        {title}
        {activeCount(f) > 0 && (
          <button type="button" className="b-lnk" onClick={() => set(NONE)}>
            Clear all
          </button>
        )}
      </div>

      <Group title="Type">
        <div className="b-types">
          <button type="button" aria-pressed={!f.type} onClick={() => set({ type: undefined, kind: undefined })}>
            All types <span className="n">{total}</span>
          </button>
          {counts.map((c) => (
            <Fragment key={c.slug}>
              <button type="button" aria-pressed={f.type === c.slug && !f.kind} aria-expanded={nested(c).length ? f.type === c.slug : undefined} onClick={() => set({ type: c.slug, kind: undefined })}>
                {c.label} <span className="n">{c.count}</span>
              </button>
              {f.type === c.slug && nested(c).length > 0 && (
                <div className="in" role="group" aria-label={`${c.label} types`}>
                  {nested(c).map((k) => (
                    <button key={k.slug} type="button" aria-pressed={f.kind === k.slug} onClick={() => set({ kind: f.kind === k.slug ? undefined : k.slug })}>
                      {k.label} <span className="n">{k.count}</span>
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      </Group>

      <Group title="Location">
        <Location key={city.id} city={city} cities={cities} areas={areas} value={f.area} onChange={(area) => set({ area })} hrefFor={(c) => searchHref(c.slug, { ...f, area: [], within: undefined, page: 1 })} />
      </Group>

      <Group title="Price (PKR)">
        <div className="b-two">
          {pick("Lowest price", f.min, "min", "Min", PRICES, price)}
          {pick("Highest price", f.max, "max", "Max", PRICES, price)}
        </div>
      </Group>

      <Group title="Size">
        <div className="b-steps5" role="group" aria-label="Size unit">
          {entriesAZ(UNITS).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={unit === k} onClick={() => set({ unit: k, size_min: undefined, size_max: undefined })}>
              {l}
            </button>
          ))}
        </div>
        <div className="b-two">
          {pick("Smallest size", f.size_min, "size_min", "Min", SIZES[unit], size)}
          {pick("Largest size", f.size_max, "size_max", "Max", SIZES[unit], size)}
        </div>
      </Group>

      {hasRooms(f) && <Group title="Beds">{steps("Beds", f.beds, 5, (v) => set({ beds: v }))}</Group>}
      {hasRooms(f) && <Group title="Baths">{steps("Baths", f.baths, 5, (v) => set({ baths: v }))}</Group>}
    </div>
  );
}
