"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { alpha, kindBySlug, nested, soldBySqft } from "../catalog";
import { priceLong } from "../format";
import { SORT_LABELS, SORTS, UNITS, activeCount, hasBaths, hasBeds, searchHref, type Filters, type Sort } from "../query";
import type { AreaNode, CategoryCount, City } from "../types";
import { useFocusTrap } from "./useFocusTrap";

const PRICES = [2_500_000, 5_000_000, 7_500_000, 10_000_000, 15_000_000, 20_000_000, 30_000_000, 50_000_000, 75_000_000, 100_000_000, 200_000_000, 500_000_000, 1_000_000_000];
const SIZES: Record<keyof typeof UNITS, number[]> = { marla: [3, 5, 7, 10, 15, 20], kanal: [1, 2, 4, 8, 10], sqft: [500, 1000, 1500, 2000, 3000, 5000], sqyd: [125, 250, 500, 1000, 2000] };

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

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="b-fsec">
      {aside ? (
        <div className="hd">
          <h3>{title}</h3>
          {aside}
        </div>
      ) : (
        <h3>{title}</h3>
      )}
      {children}
    </section>
  );
}

function toggle<T extends string>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Text match on an area or one of its other names. */
const named = (a: { name: string; aliases: string[] }, t: string) => a.name.toLowerCase().includes(t) || a.aliases.some((x) => x.toLowerCase().includes(t));

/**
 * Every area of the city in a dropdown: search, then tick areas or their parts. Ticking an area
 * covers everything below it. The chosen ones stay visible as chips under the button.
 */
function AreaPicker({ areas, value, onChange }: { areas: AreaNode[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const flat = useMemo(() => areas.flatMap((a) => [a, ...a.children]), [areas]);
  const nameOf = (slug: string) => flat.find((a) => a.slug === slug)?.name ?? slug;

  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const t = q.trim().toLowerCase();
  const shown = t ? areas.flatMap((a) => (named(a, t) ? [a] : a.children.some((c) => named(c, t)) ? [{ ...a, children: a.children.filter((c) => named(c, t)) }] : [])) : areas;
  const pickArea = (a: AreaNode) => {
    const below = new Set(a.children.map((c) => c.slug));
    onChange(value.includes(a.slug) ? value.filter((v) => v !== a.slug) : [...value.filter((v) => !below.has(v)), a.slug]);
  };
  const pickSub = (a: AreaNode, slug: string) => (value.includes(a.slug) ? onChange([...value.filter((v) => v !== a.slug), slug]) : onChange(toggle(value, slug)));
  const label = value.length ? value.slice(0, 2).map(nameOf).join(", ") + (value.length > 2 ? ` +${value.length - 2}` : "") : "All areas";

  return (
    <div ref={box} className="b-apick">
      <button type="button" className="b-ddbtn" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)}>
        <Icon name="pin" size={16} />
        <span className={value.length ? "" : "ph"}>{label}</span>
        <Icon name="chevd" size={15} strokeWidth={2.4} className="caret" />
      </button>
      {open && (
        <div className="b-ddpanel">
          <label className="b-nsearch sm">
            <Icon name="search" size={15} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sector or society" aria-label="Search areas" />
          </label>
          <ul className="b-tree" role="listbox" aria-multiselectable="true" aria-label="Areas">
            {shown.map((a) => {
              const chosen = value.includes(a.slug);
              const some = a.children.some((c) => value.includes(c.slug));
              return (
                <li key={a.slug}>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={chosen}
                      ref={(el) => {
                        if (el) el.indeterminate = !chosen && some;
                      }}
                      onChange={() => pickArea(a)}
                    />
                    <span>{a.name}</span>
                    {a.count > 0 && <span className="n">{a.count}</span>}
                  </label>
                  {a.children.length > 0 && (
                    <ul>
                      {a.children.map((c) => (
                        <li key={c.slug}>
                          <label className="row">
                            <input type="checkbox" checked={chosen || value.includes(c.slug)} onChange={() => pickSub(a, c.slug)} />
                            <span>{c.name}</span>
                            {c.count > 0 && <span className="n">{c.count}</span>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
            {!shown.length && <li className="b-muted none">No area matches “{q}”.</li>}
          </ul>
          <div className="ft">
            <button type="button" className="b-lnk" disabled={!value.length} onClick={() => onChange([])}>
              Clear
            </button>
            <button type="button" className="b-btn k sm" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
      {value.length > 0 && (
        <div className="b-chips">
          {value.map((v) => (
            <button key={v} type="button" className="b-chip sm" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Remove ${nameOf(v)}`}>
              {nameOf(v)}
              <Icon name="x" size={12} strokeWidth={3} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pills in one row: "Any" and a few choices. */
function Pills<T extends string | number>({ label, value, options, text, onChange }: { label: string; value: T | undefined; options: readonly T[]; text: (v: T) => ReactNode; onChange: (v: T | undefined) => void }) {
  return (
    <div className="b-pills" role="group" aria-label={label}>
      <button type="button" aria-pressed={value === undefined} onClick={() => onChange(undefined)}>
        Any
      </button>
      {options.map((v) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(value === v ? undefined : v)}>
          {text(v)}
        </button>
      ))}
    </div>
  );
}

/** The listing form's fields, and only those, as the type has them. A change applies at once. */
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

  const group = counts.find((c) => c.slug === f.type);
  const type = kindBySlug(f.kind)?.kind.slug ?? group?.slug;
  const unit = f.unit ?? (type && soldBySqft(type) ? "sqft" : "marla");
  const total = counts.reduce((s, c) => s + c.count, 0);

  const pick = (label: string, value: number | undefined, key: "min" | "max" | "size_min" | "size_max", none: string, options: number[], text: (v: number) => string) => (
    <label className="b-sel wide">
      <span className="b-sr">{label}</span>
      <select value={value ?? ""} onChange={(e) => set({ ...(key.startsWith("size") ? { unit } : {}), [key]: Number(e.target.value) || undefined })}>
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
      <Icon name="chevd" size={14} strokeWidth={2.4} />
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

      <Section title="Property type">
        <div className="b-pills wrap" role="group" aria-label="Property type">
          <button type="button" aria-pressed={!f.type} onClick={() => set({ type: undefined, kind: undefined, beds: undefined, baths: undefined })}>
            All <span className="n">{total}</span>
          </button>
          {counts.map((c) => (
            <button key={c.slug} type="button" aria-pressed={f.type === c.slug} onClick={() => set({ type: c.slug, kind: undefined, beds: undefined, baths: undefined, unit: undefined, size_min: undefined, size_max: undefined })}>
              {c.label} <span className="n">{c.count}</span>
            </button>
          ))}
        </div>
        {group && nested(group).length > 0 && (
          <div className="b-pills sub" role="group" aria-label={`${group.label} types`}>
            <button type="button" aria-pressed={!f.kind} onClick={() => set({ kind: undefined })}>
              All {group.label.toLowerCase()}
            </button>
            {nested(group).map((k) => (
              <button key={k.slug} type="button" aria-pressed={f.kind === k.slug} onClick={() => set({ kind: f.kind === k.slug ? undefined : k.slug })}>
                {k.label} <span className="n">{k.count}</span>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Location">
        <nav className="b-seg" aria-label="City">
          {cities.map((c) => (
            <Link key={c.id} href={searchHref(c.slug, { ...f, area: [], within: undefined, page: 1 })} scroll={false} aria-current={c.id === city.id ? "true" : undefined}>
              {c.name}
            </Link>
          ))}
        </nav>
        <AreaPicker key={city.id} areas={areas} value={f.area} onChange={(area) => set({ area })} />
      </Section>

      <Section title="Price (PKR)">
        <div className="b-two">
          {pick("Lowest price", f.min, "min", "No min", PRICES, price)}
          {pick("Highest price", f.max, "max", "No max", PRICES, price)}
        </div>
      </Section>

      <Section
        title="Size"
        aside={
          // the unit the listing form uses for this type is chosen until the buyer picks another
          <label className="b-sel unit">
            <span className="b-sr">Size unit</span>
            <select value={unit} onChange={(e) => set({ unit: e.target.value as keyof typeof UNITS, size_min: undefined, size_max: undefined })}>
              {entriesAZ(UNITS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <Icon name="chevd" size={14} strokeWidth={2.4} />
          </label>
        }
      >
        <div className="b-two">
          {pick("Smallest size", f.size_min, "size_min", "No min", SIZES[unit], size)}
          {pick("Largest size", f.size_max, "size_max", "No max", SIZES[unit], size)}
        </div>
      </Section>

      {hasBeds(f) && (
        <Section title="Bedrooms">
          <Pills label="Bedrooms" value={f.beds} options={[1, 2, 3, 4, 5]} text={(v) => (v === 5 ? "5+" : v)} onChange={(beds) => set({ beds })} />
        </Section>
      )}
      {hasBaths(f) && (
        <Section title={f.type === "commercial" ? "Washrooms" : "Bathrooms"}>
          <Pills label={f.type === "commercial" ? "Washrooms" : "Bathrooms"} value={f.baths} options={[1, 2, 3, 4, 5]} text={(v) => (v === 5 ? "5+" : v)} onChange={(baths) => set({ baths })} />
        </Section>
      )}
    </div>
  );
}
