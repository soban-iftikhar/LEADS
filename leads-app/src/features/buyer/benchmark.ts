import type { Benchmark } from "./types";

/** "About 12% below the G-13 median." Within 2% counts as the same price. */
export function benchText(b: Pick<Benchmark, "area" | "diffPct">): string {
  if (Math.abs(b.diffPct) <= 2) return `About the same as the ${b.area} median.`;
  return `About ${Math.abs(b.diffPct)}% ${b.diffPct < 0 ? "below" : "above"} the ${b.area} median.`;
}

/** Positions on the range bar in percent, with a margin so the dots never touch the edges. */
export function benchScale(b: Pick<Benchmark, "p25Lac" | "p75Lac" | "medianLac" | "thisLac">): (lac: number) => number {
  const all = [b.p25Lac, b.p75Lac, b.medianLac, b.thisLac];
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo;
  return (lac) => (span === 0 ? 50 : 8 + ((lac - lo) / span) * 84);
}
