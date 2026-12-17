import { formatNumber, formatPkr } from "@/lib/format";
import type { Side } from "@/server/modules/admin/duplicates";
import { DuplicateDecision } from "./DuplicateDecision";

type Pair = { id: string; score: number; chance: number; evidence: { key: string; label: string; bits: number }[]; a: Side; b: Side };

const MAX_BITS = 12;

function Card({ s, other }: { s: Side; other: Side }) {
  const same = (x: unknown, y: unknown) => (x === y ? "eq" : "ne");
  return (
    <article className="dup-card">
      <div className="dup-ph" style={s.photo ? { backgroundImage: `url(${s.photo})` } : undefined} aria-hidden="true">
        <span className="dup-tag">{s.portal}</span>
      </div>
      <h3>{s.title}</h3>
      <dl>
        <div className={same(s.price, other.price)}><dt>Price</dt><dd>{formatPkr(s.price)}</dd></div>
        <div className={same(s.sqft, other.sqft)}><dt>Size</dt><dd>{formatNumber(Math.round(s.sqft))} sq ft</dd></div>
        <div className={same(s.beds, other.beds)}><dt>Beds / baths</dt><dd>{s.beds ?? "–"} / {s.baths ?? "–"}</dd></div>
        <div className={same(s.place, other.place)}><dt>Place</dt><dd>{s.place}</dd></div>
        <div><dt>Type</dt><dd>{s.category} · {s.purpose}</dd></div>
      </dl>
      <a href={s.url} target="_blank" rel="noopener noreferrer" className="dup-open">Open on {s.portal} →</a>
    </article>
  );
}

/** Right column: the two ads, why the system is unsure, and the decision. */
export function DuplicateView({ pair }: { pair: Pair }) {
  return (
    <div className="conv dup">
      <div className="dup-head">
        <b>Are these the same property?</b>
        <span className="muted">The system thinks it is {pair.chance}% likely ({pair.score >= 0 ? "+" : ""}{pair.score.toFixed(1)} bits). It merges automatically only above 4 bits.</span>
      </div>
      <div className="dup-pair">
        <Card s={pair.a} other={pair.b} />
        <Card s={pair.b} other={pair.a} />
      </div>
      <section className="dup-ev" aria-label="Why the system is unsure">
        <h4>Evidence, in bits (right of the line: same property, left: different)</h4>
        {pair.evidence.map((e) => (
          <div key={e.key} className="dup-row">
            <span>{e.label}</span>
            <div className="dup-bar" role="img" aria-label={`${e.label}: ${e.bits.toFixed(1)} bits`}>
              <i className={e.bits >= 0 ? "pos" : "neg"} style={{ width: `${Math.min(50, (Math.abs(e.bits) / MAX_BITS) * 50)}%` }} />
            </div>
            <b>{e.bits >= 0 ? "+" : ""}{e.bits.toFixed(1)}</b>
          </div>
        ))}
      </section>
      <DuplicateDecision key={pair.id} id={pair.id} />
    </div>
  );
}
