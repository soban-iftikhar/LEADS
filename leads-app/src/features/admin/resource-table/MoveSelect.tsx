import type { CellValue, StatusMove } from "@/lib/admin/resource";

/** A record's status as a dropdown: what it is now, then what it can be set to. */
export function MoveSelect({ now, moves, label, onPick }: { now: CellValue | undefined; moves: StatusMove[]; label: string; onPick: (move: StatusMove) => void }) {
  const pill = typeof now === "object" && now !== null && "label" in now ? now : { label: "Not set", tone: "neutral" };
  return (
    <select
      className={`st-sel ${pill.tone}`}
      aria-label={label}
      value=""
      onChange={(e) => {
        const move = moves.find((m) => m.value === e.target.value);
        if (move) onPick(move);
      }}
    >
      <option value="">{pill.label}</option>
      {moves.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </select>
  );
}
