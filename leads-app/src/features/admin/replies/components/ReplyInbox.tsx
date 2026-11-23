import Link from "next/link";
import { cx } from "@/components/ui/cx";
import { formatRelative } from "@/lib/format";
import "./replies.css";

type Item = { id: string; name: string; last: string; at: string };

const initials = (n: string) =>
  n
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/** Left column: replies waiting, oldest first. */
export function ReplyInbox({ items, selected }: { items: Item[]; selected: string | null }) {
  return (
    <nav className="list" aria-label="Replies to check">
      {items.map((r) => (
        <Link key={r.id} href={`/admin/outreach/replies?r=${r.id}`} scroll={false} className={cx("item", r.id === selected && "on")} aria-current={r.id === selected ? "true" : undefined}>
          <span className="av g" aria-hidden="true">
            {initials(r.name)}
          </span>
          <span className="tx">
            <b>{r.name}</b>
            <span className="last">{r.last}</span>
          </span>
          <time dateTime={r.at}>{formatRelative(r.at)}</time>
        </Link>
      ))}
      {items.length === 0 && (
        <div className="empty">
          <b>All checked</b>
          <span className="muted">Nice work.</span>
        </div>
      )}
    </nav>
  );
}
