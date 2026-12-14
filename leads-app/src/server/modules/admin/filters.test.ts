import { describe, expect, it } from "vitest";
import { days, filterWhere, oneOf, range, refSearch, when } from "./filters";

describe("list filters", () => {
  it("uses only known keys with accepted values", () => {
    const map = { type: (v: string) => when(oneOf(v, ["HOUSE", "PLOT"]), (category) => ({ category })) };
    expect(filterWhere({ f: { type: "HOUSE", other: "x" } }, map)).toEqual([{ category: "HOUSE" }]);
    expect(filterWhere({ f: { type: "CASTLE" } }, map)).toEqual([]);
    expect(filterWhere({ f: { constructor: "x" } }, map)).toEqual([]);
  });

  it("reads open and closed ranges", () => {
    expect(range("1000~5000")).toEqual({ gte: 1000, lte: 5000 });
    expect(range("~5000")).toEqual({ lte: 5000 });
    expect(range("abc~")).toBeNull();
  });

  it("includes both days, in Pakistan time", () => {
    expect(days("2026-12-01~2026-12-01")).toEqual({ gte: new Date("2026-11-30T19:00:00Z"), lt: new Date("2026-12-01T19:00:00Z") });
    expect(days("yesterday~")).toBeNull();
  });

  it("finds a record by its short number", () => {
    expect(refSearch("US-3F2A1B")).toEqual([{ id: { gte: "3f2a1b00-0000-0000-0000-000000000000", lte: "3f2a1bff-ffff-ffff-ffff-ffffffffffff" } }]);
    expect(refSearch("house")).toEqual([]);
  });
});
