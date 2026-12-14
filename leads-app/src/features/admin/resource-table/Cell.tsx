import type { CellValue, Column } from "@/lib/admin/resource";
import { formatNumber, formatPkr } from "@/lib/format";

/** One table cell, drawn by column type. */
export function Cell({ col, v }: { col: Column; v: CellValue | undefined }) {
  if (v === null || v === undefined || v === "") return <span className="muted">—</span>;
  if (typeof v === "number") return <span className="num">{col.type === "money" ? formatPkr(v) : formatNumber(v)}</span>;
  if (typeof v === "string") return col.type === "long" ? <span className="long" title={v}>{v}</span> : <>{v}</>;
  if ("label" in v) return <span className={`pill ${v.tone}`}>{v.label}</span>;
  return <span className="num">{`${formatNumber(v.value)} / ${formatNumber(v.max)}`}</span>;
}
