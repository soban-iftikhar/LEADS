import "server-only";
import type { ListParams } from "@/lib/admin/resource";

/**
 * List filters on the server. Each list has a map: filter key -> the where clause for its value.
 * A key the map doesn't know, or a value it doesn't accept, is left out of the query.
 */

export type FilterMap<W> = Record<string, (value: string) => W | null>;

export function filterWhere<W>(p: Pick<ListParams, "f">, map: FilterMap<W>): W[] {
  return Object.entries(p.f).flatMap(([k, v]) => {
    const w = Object.hasOwn(map, k) ? map[k]!(v) : null;
    return w === null ? [] : [w];
  });
}

export const has = (q: string) => ({ contains: q, mode: "insensitive" as const });

/** The value when it is one of the allowed ones. */
export const oneOf = <const T extends string>(v: string, allowed: readonly T[]): T | null => allowed.find((a) => a === v) ?? null;

/** Wraps a clause that needs a value: null stays null. */
export const when = <T, W>(v: T | null, where: (v: T) => W): W | null => (v === null ? null : where(v));

export const yesNo = <W>(v: string, yes: W, no: W): W | null => (v === "yes" ? yes : v === "no" ? no : null);

const bounds = (v: string) => {
  const [min = "", max = ""] = v.split("~");
  return { min: min.trim(), max: max.trim() };
};

/** The most a Postgres integer column holds: a bigger number in the query is an error. */
export const INT_MAX = 2_147_483_647;

/** "1000~5000", "1000~" or "~5000". Pass `most` for plain integer columns. */
export function range(v: string, most = Infinity): { gte?: number; lte?: number } | null {
  const { min, max } = bounds(v);
  const num = (s: string) => (/^\d{1,15}(\.\d+)?$/.test(s) ? Math.min(Number(s), most) : undefined);
  const [gte, lte] = [num(min), num(max)];
  return gte === undefined && lte === undefined ? null : { ...(gte !== undefined ? { gte } : {}), ...(lte !== undefined ? { lte } : {}) };
}

/** Days in Pakistan, both ends included: "2026-12-01~2026-12-14". */
export function days(v: string): { gte?: Date; lt?: Date } | null {
  const { min, max } = bounds(v);
  const start = (s: string, add = 0) => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00+05:00`) : null;
    return d && !Number.isNaN(d.getTime()) ? new Date(d.getTime() + add) : undefined;
  };
  const [gte, lt] = [start(min), start(max, 86_400_000)];
  return !gte && !lt ? null : { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) };
}

/** Finds a record by the number shown in its ID column ("US-3F2A1B" or just "3F2A1B"). */
export function refSearch(q: string): { id: { gte: string; lte: string } }[] {
  const hex = /^(?:[a-z]{2,3}-)?([0-9a-f]{5,32})$/i.exec(q.trim())?.[1]?.toLowerCase();
  if (!hex) return [];
  const uuid = (fill: string) => hex.padEnd(32, fill).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return [{ id: { gte: uuid("0"), lte: uuid("f") } }];
}
