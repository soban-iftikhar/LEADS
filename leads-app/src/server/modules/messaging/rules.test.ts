import { describe, expect, it } from "vitest";
import { capPeriod, RECEIPT_AFTER, SENT, spoken } from "./rules";

describe("message rules", () => {
  it("a receipt never moves a message back", () => {
    expect(RECEIPT_AFTER.DELIVERED).not.toContain("READ");
    expect(RECEIPT_AFTER.SENT).not.toContain("DELIVERED");
    expect(RECEIPT_AFTER.FAILED).not.toContain("DELIVERED");
  });

  it("only messages that went out or came in count as said", () => {
    for (const s of ["QUEUED", "PENDING_STAFF", "FAILED"] as const) {
      expect(SENT).not.toContain(s);
      expect(spoken.status.in).not.toContain(s);
    }
    expect(spoken.status.in).toContain("RECEIVED");
  });

  it("the cap period is the UTC month", () => {
    expect(capPeriod(new Date("2026-12-31T23:59:59Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(capPeriod(new Date("2027-01-01T00:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
