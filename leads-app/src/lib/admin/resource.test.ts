import { describe, expect, it } from "vitest";
import { listQuery, parseListParams } from "./resource";

describe("list params", () => {
  it("reads the URL and falls back on bad values", () => {
    expect(parseListParams({ q: "  g-13 ", tab: "archived", f_type: "AGENCY", sort: "price.desc", page: "3", size: "50" })).toEqual({ q: "g-13", tab: "archived", f: { type: "AGENCY" }, sort: "price.desc", page: 3, size: 50 });
    expect(parseListParams({ tab: "<script>", f_city: "", sort: "price;drop", page: "-2", size: "7" })).toEqual({ q: "", tab: "all", f: {}, sort: undefined, page: 1, size: 20 });
    expect(parseListParams({ q: ["a", "b"] }).q).toBe("a");
  });

  it("writes only what differs from the defaults", () => {
    expect(listQuery({ q: "", tab: "all", f: {}, page: 1, size: 20 })).toBe("");
    expect(listQuery({ q: "dha", tab: "archived", f: { city: "islamabad" }, sort: "name.asc", page: 2, size: 50 })).toBe("q=dha&tab=archived&f_city=islamabad&sort=name.asc&size=50&page=2");
  });
});
