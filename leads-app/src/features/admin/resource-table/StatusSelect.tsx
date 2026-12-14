import { byLabel } from "@/lib/options";

/** On/off as a small dropdown in the Status column (Active / Blocked). */
export function StatusSelect({ labels, on, onChange }: { labels: { on: string; off: string }; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <select className={`st-sel ${on ? "ok" : "warn"}`} aria-label="Status" value={on ? "on" : "off"} onChange={(e) => onChange(e.target.value === "on")}>
      {byLabel([
        { value: "on", label: labels.on },
        { value: "off", label: labels.off },
      ]).map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
