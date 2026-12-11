"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { alpha, categoryBySlug } from "../catalog";
import { APPROVALS, FLAGS, FURNISHING, PAPERS, SORT_LABELS, SORTS, UNITS, activeCount, searchHref, type Filters, type Sort } from "../query";
import { useFocusTrap } from "./useFocusTrap";

type Area = { slug: string; name: string; parent: string | null; aliases: string[] };

const PRICES = [5_000_000, 10_000_000, 20_000_000, 30_000_000, 50_000_000, 100_000_000];
const priceLabel = (n: number) => (n >= 10_000_000 ? `${n / 10_000_000} Crore` : `${n / 100_000} Lac`);
const SIZES: Record<string, number[]> = { marla: [3, 5, 7, 10, 15, 20], kanal: [1, 2, 4, 8], sqft: [500, 1000, 1500, 2000, 3000, 5000] };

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

/** "Filters" button and the drawer with every filter of the URL contract (DESIGN_GUIDE 6.2). */
export function FilterButton({ city, filters, areas }: { city: string; filters: Filters; areas: Area[] }) {
  const [open, setOpen] = useState(false);
  const n = activeCount(filters);
  return (
    <>
      <button type="button" className="b-btn sm o2" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="sliders" size={16} strokeWidth={2.2} />
        Filters
        {n > 0 && <span className="b-tag y">{n}</span>}
      </button>
      {open && <FilterDrawer city={city} filters={filters} areas={areas} onClose={() => setOpen(false)} />}
    </>
  );
}

function toggle<T extends string>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function FilterDrawer({ city, filters, areas, onClose }: { city: string; filters: Filters; areas: Area[]; onClose: () => void }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [f, setF] = useState<Filters>(filters);
  const [q, setQ] = useState("");
  useFocusTrap(box, true, onClose);
  const set = (p: Partial<Filters>) => setF((cur) => ({ ...cur, ...p }));
  const cat = categoryBySlug(f.type);
  const land = f.type === "land";
  const unit = f.unit ?? (f.kind && ["apartment", "penthouse", "shop", "office"].includes(f.kind) ? "sqft" : "marla");

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? areas.filter((a) => a.name.toLowerCase().includes(t) || a.aliases.some((x) => x.includes(t))) : areas;
    // chosen areas first, then A to Z
    return [...list].sort((a, b) => Number(f.area.includes(b.slug)) - Number(f.area.includes(a.slug)) || a.name.localeCompare(b.name));
  }, [q, areas, f.area]);

  const apply = () => {
    router.push(searchHref(city, { ...f, page: 1 }));
    onClose();
  };
  const reset = () => setF({ ...filters, area: [], min: undefined, max: undefined, size_min: undefined, size_max: undefined, unit: undefined, beds: undefined, baths: undefined, papers: [], approved: [], possession: undefined, inst: undefined, flags: [], furnished: [], within: undefined });

  const pills = <K extends string>(label: string, entries: [K, string][], value: K[], onChange: (v: K[]) => void) => (
    <div className="b-fgroup">
      <b>{label}</b>
      <div className="b-chips">
        {entries.map(([k, l]) => (
          <button key={k} type="button" className="b-chip" aria-pressed={value.includes(k)} onClick={() => onChange(toggle(value, k))}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
  const counts = (label: string, value: number | undefined, max: number, onChange: (v: number | undefined) => void) => (
    <div className="b-fgroup">
      <b>{label}</b>
      <div className="b-chips">
        <button type="button" className="b-chip" aria-pressed={!value} onClick={() => onChange(undefined)}>
          Any
        </button>
        {Array.from({ length: max }, (_, i) => i + 1).map((v) => (
          <button key={v} type="button" className="b-chip" aria-pressed={value === v} onClick={() => onChange(v)}>
            {v === max ? `${v}+` : v}
          </button>
        ))}
      </div>
    </div>
  );
  const sizeSelect = (label: string, value: number | undefined, key: "size_min" | "size_max", none: string) => (
    <select className="b-in sm" aria-label={label} value={value ?? ""} onChange={(e) => set({ unit, [key]: Number(e.target.value) || undefined })}>
      <option value="">{none}</option>
      {SIZES[unit]!.map((s) => (
        <option key={s} value={s}>
          {s.toLocaleString("en-US")} {UNITS[unit as keyof typeof UNITS]}
        </option>
      ))}
    </select>
  );
  const priceSelect = (label: string, value: number | undefined, key: "min" | "max", none: string) => (
    <select className="b-in sm" aria-label={label} value={value ?? ""} onChange={(e) => set({ [key]: Number(e.target.value) || undefined })}>
      <option value="">{none}</option>
      {PRICES.map((p) => (
        <option key={p} value={p}>
          {priceLabel(p)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="b-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="panel" role="dialog" aria-modal="true" aria-labelledby="filters-title">
        <div className="ph">
          <h2 id="filters-title">Filters</h2>
          <button type="button" className="b-ib" onClick={onClose} aria-label="Close filters">
            <Icon name="x" size={16} strokeWidth={2.4} />
          </button>
        </div>
        <div className="pb">
          {cat && (
            <div className="b-fgroup">
              <b>{cat.label} type</b>
              <div className="b-chips">
                <button type="button" className="b-chip" aria-pressed={!f.kind} onClick={() => set({ kind: undefined })}>
                  All
                </button>
                {cat.kinds.map((k) => (
                  <button key={k.slug} type="button" className="b-chip" aria-pressed={f.kind === k.slug} onClick={() => set({ kind: f.kind === k.slug ? undefined : k.slug })}>
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="b-fgroup">
            <b>Area</b>
            <label className="b-nsearch">
              <Icon name="search" size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sector, society or area" aria-label="Search areas" />
            </label>
            <div className="b-arealist">
              {shown.slice(0, 60).map((a) => (
                <label key={a.slug}>
                  <input type="checkbox" checked={f.area.includes(a.slug)} onChange={() => set({ area: toggle(f.area, a.slug) })} />
                  {a.name}
                  {a.parent && <small>{a.parent}</small>}
                </label>
              ))}
              {!shown.length && (
                <span className="b-muted" style={{ padding: 12 }}>
                  No area matches “{q}”.
                </span>
              )}
            </div>
          </div>

          <div className="b-fgroup">
            <b>Price (PKR)</b>
            <div className="b-two">
              {priceSelect("Lowest price", f.min, "min", "No minimum")}
              {priceSelect("Highest price", f.max, "max", "No maximum")}
            </div>
          </div>

          <div className="b-fgroup">
            <b>Size</b>
            <div className="b-chips">
              {entriesAZ(UNITS).map(([k, l]) => (
                <button key={k} type="button" className="b-chip" aria-pressed={unit === k} onClick={() => set({ unit: k, size_min: undefined, size_max: undefined })}>
                  {l}
                </button>
              ))}
            </div>
            <div className="b-two">
              {sizeSelect("Smallest size", f.size_min, "size_min", "No minimum")}
              {sizeSelect("Largest size", f.size_max, "size_max", "No maximum")}
            </div>
          </div>

          {!land && counts("Bedrooms", f.beds, 5, (v) => set({ beds: v }))}
          {!land && counts("Bathrooms", f.baths, 4, (v) => set({ baths: v }))}
          {pills("Papers", entriesAZ(PAPERS), f.papers, (v) => set({ papers: v }))}
          {pills("Approved by", entriesAZ(APPROVALS), f.approved, (v) => set({ approved: v }))}
          {pills("Location", entriesAZ(FLAGS), f.flags, (v) => set({ flags: v }))}
          {!land && pills("Furnishing", entriesAZ(FURNISHING), f.furnished, (v) => set({ furnished: v }))}
          <div className="b-fgroup">
            <b>More</b>
            <label className="b-chk">
              <input type="checkbox" checked={!!f.inst} onChange={(e) => set({ inst: e.target.checked || undefined })} />
              Installments available
            </label>
            <label className="b-chk">
              <input type="checkbox" checked={!!f.possession} onChange={(e) => set({ possession: e.target.checked || undefined })} />
              Possession ready
            </label>
          </div>
        </div>
        <div className="pf">
          <button type="button" className="b-btn o2" onClick={reset}>
            Clear all
          </button>
          <button type="button" className="b-btn y wide" onClick={apply}>
            Show results
          </button>
        </div>
      </div>
    </div>
  );
}
