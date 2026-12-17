import Link from "next/link";
import { cx } from "@/components/ui/cx";
import "../../replies/components/replies.css";
import "./duplicates.css";

type Item = { id: string; score: number; a: string; b: string; cross: boolean; portals: string };

/** Left column: pairs waiting, other portals first (those are the ones a portal-only rule would miss). */
export function DuplicateList({ items, selected }: { items: Item[]; selected: string | null }) {
  return (
    <nav className="list" aria-label="Pairs to check">
      {items.map((r) => (
        <Link key={r.id} href={`/admin/properties/duplicates?p=${r.id}`} scroll={false} className={cx("item", r.id === selected && "on")} aria-current={r.id === selected ? "true" : undefined}>
          <span className={cx("av", r.cross ? "g" : "")} aria-hidden="true">
            {Math.round(r.score)}
          </span>
          <span className="tx">
            <b>{r.a}</b>
            <span className="last">{r.portals}</span>
          </span>
        </Link>
      ))}
      {items.length === 0 && (
        <div className="empty">
          <b>All checked</b>
          <span className="muted">Nothing uncertain right now.</span>
        </div>
      )}
    </nav>
  );
}
