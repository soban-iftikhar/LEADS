import { formatNumber, formatPkr } from "@/lib/format";
import type { Side } from "@/server/modules/admin/duplicates";
import { DuplicateDecision } from "./DuplicateDecision";
import { NoPhoto } from "./DuplicateList";

type Pair = { id: string; score: number; chance: number; same: string[]; differ: string[]; a: Side; b: Side };
type Match = "same" | "close" | "differ" | "na";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function priceMatch(x: number, y: number): Match {
  if (!x || !y) return "na";
  const gap = Math.abs(x - y) / Math.max(x, y);
  return gap < 0.005 ? "same" : gap <= 0.05 ? "close" : "differ";
}
const eq = (x: unknown, y: unknown): Match => (x == null || y == null ? "na" : x === y ? "same" : "differ");

const WORD: Record<Match, string> = { same: "Same", close: "Close", differ: "Differs", na: "Only one says" };

function Photo({ s }: { s: Side }) {
  return (
    <figure className="dv-photo">
      {s.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- portal-hosted photo, outside next/image's allowed hosts
        <img src={s.photo} alt={`Photo from the ${s.portal} ad`} referrerPolicy="no-referrer" />
      ) : (
        <span className="dv-nophoto"><NoPhoto />No photo on this ad</span>
      )}
      <figcaption>
        <span className={`dv-portal p-${s.platform}`}>{s.portal}</span>
        <b>{s.title}</b>
        {s.host && (
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            Open ad on {s.host} ↗
          </a>
        )}
      </figcaption>
    </figure>
  );
}

/** Right column: the two ads side by side, the facts in one table, and the decision. */
export function DuplicateView({ pair }: { pair: Pair }) {
  const { a, b } = pair;
  const rows: { label: string; a: string; b: string; m: Match }[] = [
    { label: "Price", a: formatPkr(a.price), b: formatPkr(b.price), m: priceMatch(a.price, b.price) },
    { label: "Size", a: `${formatNumber(Math.round(a.sqft))} sq ft`, b: `${formatNumber(Math.round(b.sqft))} sq ft`, m: Math.round(a.sqft) === Math.round(b.sqft) ? "same" : "differ" },
    { label: "Bedrooms", a: String(a.beds ?? "–"), b: String(b.beds ?? "–"), m: eq(a.beds, b.beds) },
    { label: "Bathrooms", a: String(a.baths ?? "–"), b: String(b.baths ?? "–"), m: eq(a.baths, b.baths) },
    { label: "Area", a: a.place, b: b.place, m: norm(a.place) === norm(b.place) ? "same" : "differ" },
    { label: "Type", a: `${a.category}, for ${a.purpose}`, b: `${b.category}, for ${b.purpose}`, m: a.category === b.category && a.purpose === b.purpose ? "same" : "differ" },
  ].filter((r) => !(r.a === "–" && r.b === "–")) as { label: string; a: string; b: string; m: Match }[];

  const lean = pair.chance >= 85 ? "Probably the same" : pair.chance >= 65 ? "Maybe the same" : "Unclear";

  return (
    <article className="dv" aria-labelledby="dv-q">
      <header className="dv-head">
        <div>
          <h2 id="dv-q">Is this one property?</h2>
          <p>Two ads that look alike. Check the photos and the facts, then decide.</p>
        </div>
        <span className="dv-lean">
          {lean} <b>{pair.chance}%</b>
        </span>
      </header>

      <div className="dv-photos">
        <Photo s={a} />
        <Photo s={b} />
      </div>

      <table className="dv-table">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Detail</span></th>
            <th scope="col">{a.portal}</th>
            <th scope="col">{b.portal}</th>
            <th scope="col"><span className="sr-only">Match</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={`m-${r.m}`}>
              <th scope="row">{r.label}</th>
              <td>{r.a}</td>
              <td>{r.b}</td>
              <td><span className="dv-m">{WORD[r.m]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>

      {(pair.same.length > 0 || pair.differ.length > 0) && (
        <div className="dv-why">
          {pair.same.length > 0 && <p><b>Points to same:</b> {pair.same.join(", ")}</p>}
          {pair.differ.length > 0 && <p><b>Points to different:</b> {pair.differ.join(", ")}</p>}
        </div>
      )}

      <DuplicateDecision key={pair.id} id={pair.id} />
    </article>
  );
}
