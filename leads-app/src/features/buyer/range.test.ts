import { describe, expect, it } from "vitest";
import { PRICE, SIZE, positionOf, rangeLimits, rangeText, valueAt } from "./range";

describe("range scales", () => {
  it("ends at the thresholds", () => {
    expect(valueAt(PRICE, 0)).toBe(1_000_000);
    expect(valueAt(PRICE, 1)).toBe(200_000_000);
    expect(valueAt(SIZE.marla, 0)).toBe(2);
    expect(valueAt(SIZE.marla, 1)).toBe(60);
  });

  it("only ever goes up as the handle moves right", () => {
    for (const s of [PRICE, SIZE.marla, SIZE.kanal, SIZE.sqft, SIZE.sqyd]) {
      let last = -1;
      for (let t = 0; t <= 1; t += 0.01) {
        const v = valueAt(s, t);
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
    }
  });

  it("rounds to numbers people say", () => {
    expect(valueAt(PRICE, positionOf(PRICE, 4_720_000)) % 500_000).toBe(0);
    expect(valueAt(SIZE.sqft, positionOf(SIZE.sqft, 1_234)) % 50).toBe(0);
    expect(valueAt(SIZE.marla, positionOf(SIZE.marla, 7.2))).toBe(7);
  });

  it("reads and limits a range", () => {
    expect(rangeText(PRICE, 0, 1, "Any budget")).toBe("Any budget");
    expect(rangeText(PRICE, 0, positionOf(PRICE, 20_000_000), "Any")).toBe("Up to 2 Cr");
    expect(rangeText(SIZE.marla, positionOf(SIZE.marla, 5), 1, "Any")).toBe("5 Marla and above");
    expect(rangeText(SIZE.marla, positionOf(SIZE.marla, 5), positionOf(SIZE.marla, 10), "Any")).toBe("5–10 Marla");
    expect(rangeText(PRICE, positionOf(PRICE, 5_000_000), positionOf(PRICE, 15_000_000), "Any")).toBe("50 Lac to 1.5 Cr");
    expect(rangeLimits(PRICE, 0, 1)).toEqual({ min: undefined, max: undefined });
    expect(rangeLimits(SIZE.kanal, positionOf(SIZE.kanal, 2), positionOf(SIZE.kanal, 4))).toEqual({ min: 2, max: 4 });
  });
});
