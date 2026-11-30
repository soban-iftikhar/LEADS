import { describe, expect, it } from "vitest";
import { scalePosition, verdict } from "./vitals";

describe("web vitals", () => {
  it("judges p75 against the thresholds", () => {
    expect(verdict("LCP", 2400).label).toBe("Good");
    expect(verdict("LCP", 2500).label).toBe("Good");
    expect(verdict("INP", 350).label).toBe("Needs work");
    expect(verdict("CLS", 0.3).label).toBe("Poor");
  });

  it("places the marker in its zone", () => {
    expect(scalePosition("LCP", 1250)).toBe(25);
    expect(scalePosition("LCP", 2500)).toBe(50);
    expect(scalePosition("INP", 350)).toBe(65);
    expect(scalePosition("CLS", 0.25)).toBe(80);
    expect(scalePosition("CLS", 5)).toBe(100);
  });
});
