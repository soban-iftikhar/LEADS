import { describe, expect, it } from "vitest";
import { daysLeft, isBehind } from "./orders";

const start = new Date("2026-10-01T00:00:00Z");
const end = new Date("2026-11-30T00:00:00Z"); // 60 days
const day = (n: number) => new Date(start.getTime() + n * 86_400_000);

describe("order pace", () => {
  it("is behind when delivery trails time by more than the margin", () => {
    // half the window gone: 50% elapsed, so under 35% delivered is behind
    expect(isBehind({ delivered: 30, bought: 100, start, end }, day(30))).toBe(true);
    expect(isBehind({ delivered: 36, bought: 100, start, end }, day(30))).toBe(false);
  });

  it("is never behind before it starts or without a window", () => {
    expect(isBehind({ delivered: 0, bought: 100, start, end }, day(0))).toBe(false);
    expect(isBehind({ delivered: 0, bought: 100, start: null, end: null })).toBe(false);
  });

  it("counts days left, not below zero", () => {
    expect(daysLeft(end, day(58))).toBe(2);
    expect(daysLeft(end, day(70))).toBe(0);
    expect(daysLeft(null)).toBeNull();
  });
});
