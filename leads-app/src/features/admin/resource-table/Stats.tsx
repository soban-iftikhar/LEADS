"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import type { Stat, StatSet } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";
import { filterStatsAction } from "./actions";

const ROW_MAX = 7;
const OPEN_COLS = 6;

/** Up to seven cards fit in one row, more are split over two even rows. */
const columnsFor = (n: number) => (n <= ROW_MAX ? n : Math.ceil(n / 2));

/**
 * The numbers over a list: the total, its types, and on/off at the far right. "More stats" adds
 * the same kind of cards in between, one per filter choice too (counted when first opened).
 */
export function Stats({ resource, set: { total, types, ends, more = [] } }: { resource: string; set: StatSet }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [perFilter, setPerFilter] = useState<Stat[]>([]);
  const [pending, start] = useTransition();

  const main = [total, ...types];
  const known = new Set([...main, ...ends, ...more].map((s) => s.label));
  const cards = open ? [...main, ...more, ...perFilter.filter((s) => !known.has(s.label))] : main;
  const cols = open ? Math.max(OPEN_COLS, columnsFor(main.length + ends.length)) : columnsFor(main.length + ends.length);

  const toggle = () => {
    if (open) return setOpen(false);
    start(async () => {
      const r = await filterStatsAction({ resource });
      if (r.ok) setPerFilter(r.data ?? []);
      else toast(r.error);
      setOpen(true);
    });
  };

  const card = (s: Stat, i: number, end?: boolean) => (
    <div key={`${i}-${s.label}`} className={cx("stat", s.tone, end && "end")}>
      <dt>{s.label}</dt>
      <dd className="num">{typeof s.value === "number" ? formatNumber(s.value) : s.value}</dd>
      <span className="stat-i" aria-hidden="true">
        <Icon name={s.icon} size={18} strokeWidth={1.9} />
      </span>
    </div>
  );

  return (
    <div className="stats">
      <dl className="stat-row" style={{ "--cols": cols } as CSSProperties}>
        {cards.map((s, i) => card(s, i))}
        {ends.map((s, i) => card(s, i, true))}
      </dl>
      <button type="button" className={cx("stat-more", open && "on")} aria-expanded={open} disabled={pending} onClick={toggle}>
        {pending ? "Counting…" : open ? "Less stats" : "More stats"}
        <Icon name="chevd" size={14} strokeWidth={2.2} />
      </button>
    </div>
  );
}
