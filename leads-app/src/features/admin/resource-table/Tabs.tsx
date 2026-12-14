"use client";

import { cx } from "@/components/ui/cx";
import type { Option } from "@/lib/admin/resource";
import { formatNumber } from "@/lib/format";

/** Status tabs with counts, over the filters. */
export function Tabs({ tabs, current, counts, onPick }: { tabs: Option[]; current: string; counts: Record<string, number>; onPick: (tab: string) => void }) {
  if (!tabs.length) return null;
  const known = tabs.some((t) => t.value === current);
  return (
    <div className="tabs" role="tablist" aria-label="Status">
      {tabs.map((t) => {
        const on = current === t.value || (t.value === "all" && !known);
        return (
          <button key={t.value} type="button" role="tab" aria-selected={on} className={cx(on && "on")} onClick={() => onPick(t.value)}>
            {t.label}
            {counts[t.value] !== undefined && <span className="num">({formatNumber(counts[t.value]!)})</span>}
          </button>
        );
      })}
    </div>
  );
}
