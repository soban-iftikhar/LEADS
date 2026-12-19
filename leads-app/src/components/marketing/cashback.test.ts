import { describe, expect, it } from "vitest";
import { cashback } from "./cashback";

describe("cashback", () => {
  it("pays every missing lead at the price paid for it", () => expect(cashback(100, 72, 1500)).toEqual({ missing: 28, amount: 42_000 }));
  it("pays nothing when every lead arrived, or more did", () => {
    expect(cashback(25, 25, 2000).amount).toBe(0);
    expect(cashback(25, 30, 2000)).toEqual({ missing: 0, amount: 0 });
  });
  it("pays the whole package back when none arrived", () => expect(cashback(25, 0, 2000).amount).toBe(50_000));
});
