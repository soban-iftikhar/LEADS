import Link from "next/link";
import { cx } from "@/components/ui/cx";
import type { QueueItem } from "@/server/modules/admin/duplicates";
import "./duplicates.css";

/** Left column: pairs waiting for a person, pairs across two portals first. */
export function DuplicateList({ items, selected }: { items: QueueItem[]; selected: string | null }) {
  return (
    <nav className="dq-list" aria-label="Pairs to check">
      {items.map((r) => (
        <Link key={r.id} href={`/admin/properties/duplicates?p=${r.id}`} scroll={false} className={cx("dq-item", r.id === selected && "on")} aria-current={r.id === selected ? "true" : undefined}>
          <span className="dq-thumb" aria-hidden="true">
            {/* photos come from the portals' own image hosts, so they can't go through next/image */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {r.photo ? <img src={r.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <NoPhoto />}
          </span>
          <span className="dq-tx">
            <b>{r.title}</b>
            <span className="dq-meta">
              <span className="dq-portals">{r.portals[0]} <span aria-label="and">↔</span> {r.portals[1]}</span>
              <span className="dq-chance">{r.chance}% alike</span>
            </span>
          </span>
        </Link>
      ))}
      {items.length === 0 && (
        <div className="dq-empty">
          <b>All checked</b>
          <span>Nothing uncertain right now.</span>
        </div>
      )}
    </nav>
  );
}

export function NoPhoto() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-6h4v6" />
    </svg>
  );
}
