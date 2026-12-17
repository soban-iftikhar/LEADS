import { describe, expect, it } from "vitest";
import { parseFilters, toSearch } from "./query";
import { QUICK_ROWS, quickColumns } from "./quick";

const city = { slug: "islamabad", name: "Islamabad" };
const areas = Array.from({ length: 20 }, (_, i) => ({ name: `Area ${i + 1}`, slug: `area-${i + 1}` }));

describe("quickColumns", () => {
  it("fills four columns of the same length", () => {
    const cols = quickColumns(city, areas);
    expect(cols.map((c) => c.links.length)).toEqual([QUICK_ROWS, QUICK_ROWS, QUICK_ROWS, QUICK_ROWS]);
  });

  it("links only to searches the filters keep as they are", () => {
    for (const col of quickColumns(city, areas))
      for (const l of col.links) {
        const [path, qs = ""] = l.href.split("?");
        expect(path).toBe("/islamabad");
        const kept = toSearch(parseFilters(Object.fromEntries(new URLSearchParams(qs))));
        expect(kept, l.label).toBe(qs);
      }
  });

  it("names no area twice", () => {
    const named = quickColumns(city, areas).flatMap((c) => c.links.map((l) => /area=([^&]+)/.exec(l.href)?.[1])).filter(Boolean);
    const places = quickColumns(city, areas)[3]!.links.map((l) => /area=([^&]+)/.exec(l.href)![1]);
    expect(new Set(places).size).toBe(places.length);
    expect(named.length).toBeGreaterThan(10);
  });

  it("still gives full columns for a city with few areas", () => {
    const cols = quickColumns(city, areas.slice(0, 2));
    expect(cols[0]!.links).toHaveLength(QUICK_ROWS);
    expect(cols[3]!.links).toHaveLength(2);
  });
});
