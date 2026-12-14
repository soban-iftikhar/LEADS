import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { benchScale, benchText } from "../benchmark";
import type { Benchmark, DetailRow, PropertyDetail, PublicFile } from "../types";

// The text tabs of the property page (DESIGN_GUIDE 7.3). Server components: no script needed.

const FACT_ICONS: Record<string, IconName> = {
  Type: "tag",
  Size: "ruler",
  Price: "cash",
  "Price per marla": "trend",
  "Price per sq ft": "trend",
  Bedrooms: "bed",
  Bathrooms: "bath",
  Area: "pin",
  City: "map",
  Address: "street",
  "Listed on": "cal",
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

function Facts({ title, rows }: { title: string; rows: DetailRow[] }) {
  return (
    <section className="b-factbox">
      <h2 className="b-h22">{title}</h2>
      <dl>
        {rows.map((r) => (
          <div key={r.label}>
            <Icon name={FACT_ICONS[r.label] ?? "info"} size={20} />
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The facts of the listing, then its features and what the seller wrote. */
export function DetailsPanel({ p }: { p: PropertyDetail }) {
  const rows: DetailRow[] = [...p.details, ...(p.publishedAt ? [{ label: "Listed on", value: day.format(new Date(p.publishedAt)) }] : []), { label: "Listing no.", value: p.ref }];
  return (
    <div className="b-stack">
      <Facts title="Details" rows={rows} />
      {p.features.length > 0 && (
        <section className="b-dgroup">
          <h2 className="b-h22">Features</h2>
          <div className="b-fitems">
            {p.features.map((f) => (
              <div key={f} className="b-fitem">
                <Icon name="check" size={18} strokeWidth={3} />
                {f}
              </div>
            ))}
          </div>
        </section>
      )}
      {p.description && (
        <section className="b-dgroup">
          <h2 className="b-h22">Description</h2>
          <p className="b-desc">{p.description}</p>
        </section>
      )}
    </div>
  );
}

export function VideosPanel({ videos }: { videos: PublicFile[] }) {
  return (
    <div className="b-videos">
      {videos.map((v) => (
        <figure key={v.id}>
          {/* sellers' own clips, uploaded without a caption track */}
          <video src={v.url} controls preload="metadata" playsInline aria-label={v.title} />
          <figcaption>{v.title}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function DocumentsPanel({ documents }: { documents: PublicFile[] }) {
  return (
    <ul className="b-docs">
      {documents.map((d) => (
        <li key={d.id}>
          <a href={d.url} target="_blank" rel="noopener noreferrer">
            <Icon name="doc" size={20} />
            <span>{d.title}</span>
            <small>Open</small>
          </a>
        </li>
      ))}
    </ul>
  );
}

function BenchmarkCard({ b }: { b: Benchmark }) {
  const at = benchScale(b);
  return (
    <section className="b-dgroup">
      <h2 className="b-h22">Compared with {b.area}</h2>
      <div className="b-bench" style={{ marginTop: 0 }}>
        <span className="line">{benchText(b)}</span>
        <div className="b-range" role="img" aria-label={`This property ${b.thisLac} Lac per marla, area median ${b.medianLac} Lac`} style={{ marginTop: 28 }}>
          <span className="iqr" style={{ left: `${at(b.p25Lac)}%`, width: `${at(b.p75Lac) - at(b.p25Lac)}%` }} />
          <span className="med" style={{ left: `${at(b.medianLac)}%` }} />
          <span className="me" style={{ left: `${at(b.thisLac)}%` }} />
        </div>
        <div className="b-legend">
          <span>This property: {b.thisLac} Lac</span>
          <span>Median: {b.medianLac} Lac</span>
        </div>
        <span className="b-muted">
          Lac per marla for {b.kindPlural} in {b.area}, asked in the last 90 days. Usual range {b.p25Lac} to {b.p75Lac}.
        </span>
      </div>
    </section>
  );
}

export function PricePanel({ p }: { p: PropertyDetail }) {
  return (
    <div className="b-stack">
      <Facts title="Price" rows={p.details.filter((r) => /price|size/i.test(r.label))} />
      {p.benchmark && <BenchmarkCard b={p.benchmark} />}
    </div>
  );
}
