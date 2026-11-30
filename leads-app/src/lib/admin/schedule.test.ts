import { describe, expect, it } from "vitest";
import { nextRun } from "./schedule";

// 23 Nov 2026, 9:40 pm in Karachi
const NOW = new Date("2026-11-23T16:40:00Z");
const karachi = (d: Date) => new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 16);

describe("schedule next run", () => {
  it("runs hourly rules on their step from midnight", () => {
    expect(karachi(nextRun("EVERY_2H", NOW))).toBe("2026-11-23T22:00");
    expect(karachi(nextRun("EVERY_3H", NOW))).toBe("2026-11-24T00:00");
    expect(karachi(nextRun("EVERY_6H", NOW))).toBe("2026-11-24T00:00");
  });

  it("runs the daily rule at 3 am, tomorrow once it has passed", () => {
    expect(karachi(nextRun("DAILY_3AM", NOW))).toBe("2026-11-24T03:00");
    expect(karachi(nextRun("DAILY_3AM", new Date("2026-11-23T20:00:00Z")))).toBe("2026-11-24T03:00");
  });

  it("is always after now, even exactly on a step", () => {
    const onStep = new Date("2026-11-23T17:00:00Z"); // 10 pm Karachi
    expect(karachi(nextRun("EVERY_2H", onStep))).toBe("2026-11-24T00:00");
  });
});
