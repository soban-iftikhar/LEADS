import { Icon } from "@/components/ui/Icon";
import { benchScale, benchText } from "../benchmark";
import type { Benchmark, DetailGroup, DetailRow, PropertyDetail } from "../types";

// The text tabs of the property page (DESIGN_GUIDE 7.3). Server components: no script needed.

function Table({ title, rows }: { title: string; rows: DetailRow[] }) {
  return (
    <section className="b-dgroup">
      <h2 className="b-dlabel">{title}</h2>
      <div className="b-dtable">
        {rows.map((r) => (
          <div key={r.label} className="b-drow">
            <span>{r.label}</span>
            <b>{r.value}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

export function OverviewPanel({ p }: { p: PropertyDetail }) {
  return (
    <>
      <div className="b-bigprice">{p.priceText}</div>
      <div className="b-ochips">
        {p.chips.map((c) => (
          <span key={c} className="b-ochip">
            {c}
          </span>
        ))}
      </div>
      {p.description && (
        <>
          <h2 className="b-h22" style={{ margin: "32px 0 10px" }}>
            Description
          </h2>
          <p className="b-desc">{p.description}</p>
        </>
      )}
    </>
  );
}

export function DetailsPanel({ groups }: { groups: DetailGroup[] }) {
  return groups.map((g) => <Table key={g.title} title={g.title} rows={g.rows} />);
}

export function FeaturesPanel({ groups }: { groups: PropertyDetail["features"] }) {
  return groups.map((g) => (
    <section key={g.title} className="b-dgroup">
      <h2 className="b-dlabel">{g.title}</h2>
      <div className="b-fitems">
        {g.items.map((f) => (
          <div key={f} className="b-fitem">
            <Icon name="check" size={18} strokeWidth={3} />
            {f}
          </div>
        ))}
      </div>
    </section>
  ));
}

function BenchmarkCard({ b }: { b: Benchmark }) {
  const at = benchScale(b);
  return (
    <section className="b-dgroup">
      <h2 className="b-dlabel">Compared with {b.area}</h2>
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
          Lac per marla for {b.kindPlural} in {b.area}, checked in the last 90 days. Usual range {b.p25Lac} to {b.p75Lac}.
        </span>
      </div>
    </section>
  );
}

export function PricePanel({ p }: { p: PropertyDetail }) {
  return (
    <>
      <div className="b-bigprice">{p.priceText}</div>
      {p.perUnit && <p className="b-muted" style={{ margin: "4px 0 24px", fontSize: 15 }}>{p.perUnit}</p>}
      <Table title="Payment" rows={p.payment} />
      {p.benchmark && <BenchmarkCard b={p.benchmark} />}
    </>
  );
}
