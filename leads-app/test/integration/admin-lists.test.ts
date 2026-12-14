import { afterAll, describe, expect, it } from "vitest";
import { adminResource, filterStats } from "@/features/admin/registry";
import { PDF_MAX_ROWS } from "@/lib/admin/constants";
import { parseListParams, type Filter } from "@/lib/admin/resource";
import { prisma } from "@/server/db";

// Every admin list against the real database: each tab, sort and filter has to run, and a filter
// nobody matches has to empty the list (a filter the service forgot would leave it full).
// Reads only, so it can also be pointed at a filled database with TEST_DATABASE_URL.

const KEYS = ["users", "selection", "areas", "listings", "review", "campaigns", "templates", "contacts", "leads", "reports", "buyers", "visits", "support", "orders", "payments", "sources", "schedules", "packages", "keys", "activity", "blog"];
const NO_MATCH: Record<Filter["kind"], string> = { text: "zzqqxx", range: "99999999999~", date: "1990-01-01~1990-01-02", select: "" };

afterAll(() => prisma.$disconnect());

describe.each(KEYS)("%s", (key) => {
  const { config, list, stats, options = {}, details } = adminResource(key);
  const load = (query: Record<string, string>) => list(parseListParams(query), PDF_MAX_ROWS);

  it("fills every column and opens a record", async () => {
    const { rows, total } = await load({});
    expect(rows).toHaveLength(Math.min(total, PDF_MAX_ROWS));
    if (rows[0]) expect(Object.keys(rows[0].cells)).toEqual(expect.arrayContaining(config.columns.map((c) => c.key)));
    if (rows[0] && details) await details(rows[0].id);
  });

  it("has numbers that add up: the types, or the types with on and off, make the total", async () => {
    if (!stats) return;
    const { total, types, ends, more = [] } = await stats();
    for (const s of [total, ...types, ...ends, ...more]) expect(String(s.value), s.label).not.toMatch(/NaN|undefined|null/);
    const sum = (list: typeof types) => list.reduce((n, s) => n + Number(s.value), 0);
    expect([sum(types), sum([...types, ...ends])]).toContain(total.value);
    expect(ends).toHaveLength(2);
    expect(total.value).toBe((await load({})).total);
  });

  it("runs every tab and sort", async () => {
    for (const t of config.tabs ?? []) await load({ tab: t.value });
    if (config.restorable) await load({ tab: "archived" });
    for (const c of config.columns) if (c.sort) for (const dir of ["asc", "desc"]) await load({ sort: `${c.sort}.${dir}` });
  });

  it("counts every choice of its filters", async () => {
    const all = (await load({})).total;
    for (const s of await filterStats(key)) expect(s.value, s.label).toBeLessThanOrEqual(all);
  });

  it("runs every filter", async () => {
    const all = (await load({})).total;
    expect((await load({ q: "zzqqxx" })).total).toBe(0);
    for (const f of config.filters ?? []) {
      if (f.kind !== "select") {
        expect((await load({ [`f_${f.key}`]: NO_MATCH[f.kind] })).total, f.label).toBe(0);
        continue;
      }
      const choices = (await options[f.key]?.()) ?? f.options ?? [];
      const totals = [];
      for (const o of choices.slice(0, 12)) totals.push((await load({ [`f_${f.key}`]: o.value })).total);
      if (all > 0 && choices.length > 1 && choices.length <= 12) expect(Math.min(...totals), `${f.label} filters nothing`).toBeLessThan(all);
    }
  });
});
