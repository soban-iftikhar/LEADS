import { describe, expect, it, vi } from "vitest";
import { nearestPlaces } from "./nearest";

const places = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), name: "", sub: "", lat: 0, lng: 0 }));

describe("nearestPlaces", () => {
  it("asks once when there is enough close by", async () => {
    const find = vi.fn(async () => ({ places: places(10), full: false }));
    expect(await nearestPlaces(find)).toHaveLength(10);
    expect(find).toHaveBeenCalledTimes(1);
  });
  it("looks further once when there is little close by", async () => {
    const find = vi.fn(async () => ({ places: places(2), full: false }));
    expect(await nearestPlaces(find)).toHaveLength(2);
    expect(find.mock.calls).toEqual([[1.5], [5]]);
  });
  it("shrinks the search while answers are cut off, and stops after three", async () => {
    const find = vi.fn(async (km: number) => ({ places: places(1, km * 100), full: true }));
    expect(await nearestPlaces(find)).toHaveLength(3);
    expect(find.mock.calls).toEqual([[1.5], [0.75], [0.375]]);
  });
});
