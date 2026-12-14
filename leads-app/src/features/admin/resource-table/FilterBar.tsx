"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { SEARCH_DEBOUNCE_MS } from "@/lib/admin/constants";
import type { Filter, ListParams, ResourceConfig } from "@/lib/admin/resource";
import { byLabel, type Option } from "@/lib/options";

type Props = { config: ResourceConfig; params: ListParams; options: Record<string, Option[]>; set: (patch: Partial<ListParams>) => void };

/** Search and the main filters on one line; every other filter under "More Filters". */
export function FilterBar({ config, params, options, set }: Props) {
  const filters = config.filters ?? [];
  const main = filters.filter((f) => !f.more);
  const rest = filters.filter((f) => f.more);
  const used = rest.filter((f) => params.f[f.key]).length;
  const [open, setOpen] = useState(used > 0);
  const put = (key: string, value: string) => {
    const f = { ...params.f, [key]: value };
    if (!value) delete f[key];
    set({ f });
  };
  const control = (f: Filter) => <FilterControl key={`${f.key}:${params.f[f.key] ?? ""}`} filter={f} options={options[f.key] ?? f.options ?? []} value={params.f[f.key] ?? ""} onChange={(v) => put(f.key, v)} />;

  return (
    <section className="card filters-c" aria-label="Filters">
      <div className="f-main">
        <SearchBox initial={params.q} label={config.title} onSearch={(q) => set({ q })} />
        {main.map(control)}
        {rest.length > 0 && (
          <button type="button" className={cx("btn", open && "on")} aria-expanded={open} aria-controls="more-filters" onClick={() => setOpen(!open)}>
            <Icon name="sliders" size={16} />
            More Filters{used > 0 ? ` (${used})` : ""}
          </button>
        )}
        <button type="button" className="btn" disabled={!params.q && Object.keys(params.f).length === 0} onClick={() => set({ q: "", f: {} })}>
          <Icon name="x" size={15} />
          Clear
        </button>
      </div>
      {open && rest.length > 0 && (
        <div id="more-filters" className="f-more">
          {rest.map(control)}
        </div>
      )}
    </section>
  );
}

function FilterControl({ filter: f, options, value, onChange }: { filter: Filter; options: Option[]; value: string; onChange: (v: string) => void }) {
  if (f.kind === "select")
    return (
      <select className={cx("f-in", value && "set")} aria-label={f.label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{f.label}</option>
        {byLabel(options).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  if (f.kind === "text") return <Typed className={cx("f-in", value && "set")} label={f.label} placeholder={f.label} initial={value} onCommit={(v) => onChange(v)} />;

  // a pair: from and to
  const [min = "", max = ""] = value.split("~");
  const pair = (a: string, b: string) => onChange(a || b ? `${a}~${b}` : "");
  const date = f.kind === "date";
  return (
    <fieldset className={cx("f-pair", value && "set")}>
      <legend>{f.label}</legend>
      <Typed type={date ? "date" : "number"} label={`${f.label} from`} placeholder="Min" initial={min} onCommit={(v) => pair(v, max)} />
      <span aria-hidden="true">–</span>
      <Typed type={date ? "date" : "number"} label={`${f.label} to`} placeholder="Max" initial={max} onCommit={(v) => pair(min, v)} />
    </fieldset>
  );
}

/** An input that applies when you press Enter or leave it, not on every key. */
function Typed({ initial, onCommit, label, type = "text", ...rest }: { initial: string; onCommit: (v: string) => void; label: string; type?: "text" | "number" | "date"; placeholder?: string; className?: string }) {
  const [v, setV] = useState(initial);
  const commit = () => v.trim() !== initial && onCommit(v.trim());
  return <input {...rest} type={type} min={type === "number" ? 0 : undefined} aria-label={label} maxLength={80} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />;
}

function SearchBox({ initial, label, onSearch }: { initial: string; label: string; onSearch: (q: string) => void }) {
  const [value, setValue] = useState(initial);
  // the URL changed from outside (Clear, header search): show it
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    if (value.trim() !== initial) setValue(initial);
  }
  useEffect(() => {
    // only real edits: the URL already holds `initial`
    if (value.trim() === initial) return;
    const t = setTimeout(() => onSearch(value.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // onSearch changes with every render of the parent; the debounce follows the text only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, initial]);
  return <input className="f-in f-search" type="search" placeholder="Search" aria-label={`Search ${label}`} value={value} onChange={(e) => setValue(e.target.value)} maxLength={100} />;
}
