/** Crawl schedule repeat rules and their next run, in Karachi time (UTC+5, no daylight saving). */

export const REPEATS = [
  { value: "EVERY_2H", label: "Every 2 h", hours: 2 },
  { value: "EVERY_3H", label: "Every 3 h", hours: 3 },
  { value: "EVERY_6H", label: "Every 6 h", hours: 6 },
  { value: "DAILY_3AM", label: "Daily 3 am", hours: 24 },
] as const;
export type Repeat = (typeof REPEATS)[number]["value"];

const HOUR_MS = 3_600_000;
const TZ_MS = 5 * HOUR_MS;

/**
 * The next run strictly after `now`. Hourly rules run on the hour, on multiples of their step
 * from Karachi midnight (2 h: 00:00, 02:00 …); the daily one at 03:00.
 */
export function nextRun(repeat: Repeat, now: Date = new Date()): Date {
  const local = now.getTime() + TZ_MS;
  const dayStart = Math.floor(local / (24 * HOUR_MS)) * 24 * HOUR_MS;
  if (repeat === "DAILY_3AM") {
    const today = dayStart + 3 * HOUR_MS;
    return new Date((local < today ? today : today + 24 * HOUR_MS) - TZ_MS);
  }
  const step = (REPEATS.find((r) => r.value === repeat)?.hours ?? 6) * HOUR_MS;
  const next = dayStart + (Math.floor((local - dayStart) / step) + 1) * step;
  return new Date(next - TZ_MS);
}
