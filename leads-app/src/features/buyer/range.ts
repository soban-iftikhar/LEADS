import { UNITS } from "./query";

// Scales for the hero's budget and size sliders. A handle's position (0 to 1) maps onto the range
// exponentially, so the low end, where most buyers are, gets as much room as the top. Values are
// rounded to numbers people actually say ("45 Lac", "2.5 Cr", "7 Marla", "1,250 sq ft").
// A handle at either end means no limit on that side.

export type Unit = keyof typeof UNITS;
/** `bare` is the number alone, for "5.5–14 Marla"; prices keep their unit on both ends ("55 Lac to 1.9 Cr"). */
export type Scale = { min: number; max: number; round: (v: number) => number; format: (v: number) => string; bare?: (v: number) => string };

const LAC = 100_000;
const CRORE = 10_000_000;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const to = (v: number, step: number) => Math.round(v / step) * step;
const num = (v: number) => Number(v.toFixed(2)).toLocaleString("en-US");

export const pkr = (v: number) => (v >= CRORE ? `${num(v / CRORE)} Cr` : `${num(v / LAC)} Lac`);

/** Value at a handle position. */
export function valueAt(s: Scale, t: number): number {
  const v = s.min * Math.pow(s.max / s.min, clamp01(t));
  return Math.min(s.max, Math.max(s.min, s.round(v)));
}

/** Handle position for a value (the inverse of valueAt, before rounding). */
export function positionOf(s: Scale, v: number): number {
  return clamp01(Math.log(v / s.min) / Math.log(s.max / s.min));
}

export const PRICE: Scale = {
  min: 10 * LAC,
  max: 20 * CRORE,
  round: (v) => (v < CRORE ? to(v, 5 * LAC) : v < 10 * CRORE ? to(v, 10 * LAC) : to(v, 50 * LAC)),
  format: pkr,
};

const sizeRound = (v: number) => (v < 10 ? to(v, 0.5) : v < 100 ? to(v, 1) : v < 1000 ? to(v, 10) : v < 10_000 ? to(v, 50) : to(v, 100));
const sized = (min: number, max: number, unit: string): Scale => ({ min, max, round: sizeRound, format: (v) => `${num(v)} ${unit}`, bare: num });

export const SIZE: Record<Unit, Scale> = {
  marla: sized(2, 60, "Marla"),
  kanal: sized(1, 20, "Kanal"),
  sqft: sized(100, 20_000, "sq ft"),
  sqyd: sized(50, 5_000, "sq yd"),
};

/** Where both handles start: around the middle, so either can be dragged either way. */
export const START: { lo: number; hi: number } = { lo: 0.3, hi: 0.7 };
/** Handles never get closer than this. */
export const GAP = 0.04;

/** What a range says: "Any", "Up to 2 Cr", "50 Lac to 1.5 Cr", "5–10 Marla", "5 Cr and above". */
export function rangeText(s: Scale, lo: number, hi: number, any: string): string {
  const atMin = lo <= 0;
  const atMax = hi >= 1;
  if (atMin && atMax) return any;
  if (atMin) return `Up to ${s.format(valueAt(s, hi))}`;
  if (atMax) return `${s.format(valueAt(s, lo))} and above`;
  if (s.bare) return `${s.bare(valueAt(s, lo))}–${s.format(valueAt(s, hi))}`;
  return `${s.format(valueAt(s, lo))} to ${s.format(valueAt(s, hi))}`;
}

/** The filter values for a range: nothing on a side whose handle is at the end. */
export function rangeLimits(s: Scale, lo: number, hi: number): { min?: number; max?: number } {
  return { min: lo > 0 ? valueAt(s, lo) : undefined, max: hi < 1 ? valueAt(s, hi) : undefined };
}
