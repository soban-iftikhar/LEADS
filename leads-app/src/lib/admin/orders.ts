/** An order is "behind" when its share of delivered leads trails its share of elapsed days by this much. */
export const BEHIND_MARGIN = 0.15;

const DAY_MS = 86_400_000;

type Window = { delivered: number; bought: number; start: Date | null; end: Date | null };

export function isBehind({ delivered, bought, start, end }: Window, now: Date = new Date()): boolean {
  if (!start || !end) return false;
  const span = end.getTime() - start.getTime();
  const elapsed = span > 0 ? Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / span)) : 1;
  return delivered / Math.max(1, bought) < elapsed - BEHIND_MARGIN;
}

/** Whole days until the window ends (0 once it has). */
export const daysLeft = (end: Date | null, now: Date = new Date()) => (end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS)) : null);
