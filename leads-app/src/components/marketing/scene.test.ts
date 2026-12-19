import { describe, expect, it } from "vitest";
import { buyersFor, captionAt, progressOf, SCENE, sceneStep } from "./scene";

describe("the street story", () => {
  it("runs from a quiet street to sold, and never backwards", () => {
    expect(sceneStep(-1)).toBe(0);
    expect(sceneStep(1)).toBe(6);
    const steps = Array.from({ length: 101 }, (_, i) => sceneStep(i / 100));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(steps).size).toBe(7);
  });

  it("tapping a written step scrolls to the place where that step is shown", () => {
    for (const i of [0, 1, 2, 3]) expect(captionAt(sceneStep(progressOf(i)), 4)).toBe(i);
  });

  it("stays on the last written step when staff keep fewer than four", () => {
    expect(captionAt(6, 2)).toBe(1);
    expect(captionAt(6, 1)).toBe(0);
  });

  it("messages six other homes for every house, and two of them say yes", () => {
    for (const h of SCENE.houses) {
      const { cands, yes } = buyersFor(h.id);
      expect(new Set(cands).size).toBe(6);
      expect(cands).not.toContain(h.id);
      expect(yes.every((id) => cands.includes(id))).toBe(true);
      expect(yes).toHaveLength(2);
    }
  });
});
