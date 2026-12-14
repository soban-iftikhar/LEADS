import "server-only";
import type { Prisma } from "@prisma/client";
import type { CellValue, Stat } from "@/lib/admin/resource";
import { has } from "./filters";

/** Small pieces every admin list service shares. */

/** Rows per tab, for the counts on the tabs. */
export async function tabCounts(tabs: readonly string[], count: (tab: string) => Promise<number>): Promise<Record<string, number>> {
  const n = await Promise.all(tabs.map(count));
  return Object.fromEntries(tabs.map((t, i) => [t, n[i]!]));
}

/** The two cards at the far right of the numbers: how many are on, and how many are off. */
export const onOff = (on: number, off: number, onLabel = "Active", offLabel = "Blocked"): Stat[] => [
  { label: onLabel, value: on, icon: "check", tone: "ok" },
  { label: offLabel, value: off, icon: "ban", tone: "warn" },
];

/** What a list needs to name a customer: the agency name for agencies, else the person. */
export const CUSTOMER = { select: { fullName: true, email: true, customer: { select: { displayName: true } } } } satisfies Prisma.UserDefaultArgs;
export const customerName = (u: { fullName: string; email: string; customer: { displayName: string } | null }) => u.customer?.displayName || u.fullName || u.email;
export const customerHas = (q: string): Prisma.UserWhereInput => ({ OR: [{ customer: { displayName: has(q) } }, { fullName: has(q) }, { email: has(q) }] });

export const yesNoPill = (v: boolean): CellValue => (v ? { label: "Yes", tone: "ok" } : { label: "No", tone: "neutral" });

export const big = (v: bigint | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

/** The first moment of this month in Karachi. */
export function startOfMonth(now = new Date()): Date {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit" }).format(now).split("-");
  return new Date(`${y}-${m}-01T00:00:00+05:00`);
}

export const WEEK_MS = 7 * 86_400_000;
export const weekAgo = () => new Date(Date.now() - WEEK_MS);
