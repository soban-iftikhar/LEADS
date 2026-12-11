import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";

// Small building blocks every buyer page shares, so headings, strips and bands look the same everywhere.

const TRUST: { icon: IconName; title: string; text: string }[] = [
  { icon: "pin", title: "Visited in person", text: "Our field team stands at the gate before a listing goes live." },
  { icon: "doc", title: "Papers seen", text: "Registry, transfer letter or file checked with the seller." },
  { icon: "trend", title: "Price compared", text: "Every price is set against the area average per marla." },
  { icon: "shield", title: "Free for buyers", text: "No fee, no commission. Talk to the seller directly." },
];

export function TrustStrip({ label = "Why buy on LEADS" }: { label?: string }) {
  return (
    <section className="b-trust" aria-label={label}>
      {TRUST.map((t) => (
        <div key={t.title}>
          <span className="ti">
            <Icon name={t.icon} size={20} strokeWidth={2.2} />
          </span>
          <span>
            <b>{t.title}</b>
            <span>{t.text}</span>
          </span>
        </div>
      ))}
    </section>
  );
}

export function SectionHead({ title, sub, action, as: H = "h2", id }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; as?: "h1" | "h2"; id?: string }) {
  return (
    <div className="b-sh">
      <div>
        <H id={id}>{title}</H>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="b-lnk">
      {children}
      <Icon name="arrow" size={14} strokeWidth={2.4} />
    </Link>
  );
}

export function Kpis({ items }: { items: { value: string; label: string }[] }) {
  return (
    <div className="b-kpis">
      {items.map((k) => (
        <div key={k.label} className="b-kpi">
          <b>{k.value}</b>
          <span>{k.label}</span>
        </div>
      ))}
    </div>
  );
}

export function DarkBand({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return (
    <section className="b-band">
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      {action}
    </section>
  );
}

/** Numbered pages with first/last and gaps: 1 … 4 5 6 … 12. */
export function Pagination({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (n: number) => string }) {
  if (pages <= 1) return null;
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const nums = [...set].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1]! > 1) out.push("gap");
    out.push(n);
  });
  return (
    <nav className="b-pages" aria-label="Pages">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} aria-label="Previous page" rel="prev">
          <Icon name="back" size={16} strokeWidth={2.4} />
        </Link>
      ) : (
        <span className="off" aria-hidden="true">
          <Icon name="back" size={16} strokeWidth={2.4} />
        </span>
      )}
      {out.map((n, i) =>
        n === "gap" ? (
          <span key={`g${i}`} className="gap">
            …
          </span>
        ) : (
          <Link key={n} href={hrefFor(n)} aria-current={n === page ? "page" : undefined}>
            {n}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={hrefFor(page + 1)} aria-label="Next page" rel="next">
          <Icon name="next" size={16} strokeWidth={2.4} />
        </Link>
      ) : (
        <span className="off" aria-hidden="true">
          <Icon name="next" size={16} strokeWidth={2.4} />
        </span>
      )}
    </nav>
  );
}

export function Breadcrumb({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="b-crumb">
      {items.map((it, i) => (
        <span key={it.name} className="b-row" style={{ gap: 6 }}>
          {it.href ? <Link href={it.href}>{it.name}</Link> : <span aria-current="page">{it.name}</span>}
          {i < items.length - 1 && <span aria-hidden="true">/</span>}
        </span>
      ))}
    </nav>
  );
}

export function JsonLd({ data }: { data: unknown }) {
  // JSON in a script tag: escape "<" so text from the database can never close the tag
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
