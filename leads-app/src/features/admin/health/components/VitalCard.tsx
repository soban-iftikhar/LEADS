import type { Verdict } from "@/lib/admin/vitals";
import "./health.css";

type Props = { name: string; label: string; unit: string; value: number | null; samples: number; verdict: Verdict | null; position: number | null };

const show = (name: string, v: number) => (name === "CLS" ? v.toFixed(2) : name === "LCP" ? v.toFixed(1) : String(Math.round(v)));

/** One vital at p75 with a good / needs work / poor scale. */
export function VitalCard({ name, label, unit, value, samples, verdict, position }: Props) {
  return (
    <section className="card vt" aria-label={`${name}, ${label}`}>
      <div className="hd">
        <span>
          {name} <small className="muted">· {label}</small>
        </span>
        {verdict && (
          <span className={`pill ${verdict.tone}`}>
            <i />
            {verdict.label}
          </span>
        )}
      </div>
      <div className="v num">
        {value === null ? "—" : show(name, value)}
        {value !== null && unit && <small>{unit}</small>}
      </div>
      <div className="vscale" role="img" aria-label={value === null ? `${name}: no data yet` : `${name} p75 ${show(name, value)}${unit}: ${verdict?.label}`}>
        <i />
        <i />
        <i />
        {position !== null && <b style={{ left: `calc(${position}% - 1px)` }} />}
      </div>
      <small className="muted">{samples ? `${samples} visits` : "No visits measured yet"}</small>
    </section>
  );
}
