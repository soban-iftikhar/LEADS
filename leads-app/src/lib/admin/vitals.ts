/** Core Web Vitals thresholds (web.dev): good up to `good`, poor from `poor`. */
export const VITALS = {
  LCP: { label: "Largest paint", unit: "s", good: 2500, poor: 4000, scale: (ms: number) => ms / 1000 },
  INP: { label: "Response to input", unit: "ms", good: 200, poor: 500, scale: (ms: number) => ms },
  CLS: { label: "Layout shift", unit: "", good: 0.1, poor: 0.25, scale: (v: number) => v },
} as const;
export type VitalName = keyof typeof VITALS;

export type Verdict = { label: "Good" | "Needs work" | "Poor"; tone: "ok" | "warn" | "neutral" };

export function verdict(name: VitalName, p75: number): Verdict {
  const t = VITALS[name];
  if (p75 <= t.good) return { label: "Good", tone: "ok" };
  if (p75 <= t.poor) return { label: "Needs work", tone: "warn" };
  return { label: "Poor", tone: "neutral" };
}

/**
 * Marker position (0–100%) on the 3-zone bar, whose zones are 50% / 30% / 20% wide (5fr 3fr 2fr):
 * good fills the first half, needs-work the next 30%, and poor runs to twice the poor threshold.
 */
export function scalePosition(name: VitalName, p75: number): number {
  const { good, poor } = VITALS[name];
  if (p75 <= good) return (p75 / good) * 50;
  if (p75 <= poor) return 50 + ((p75 - good) / (poor - good)) * 30;
  return Math.min(100, 80 + ((p75 - poor) / poor) * 20);
}
