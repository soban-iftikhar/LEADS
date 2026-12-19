import { describe, expect, it } from "vitest";
import { generalSchema, validIban } from "./schema";

const base = { channel: "WA_LINK", deliveryDays: "60", aiThreshold: "70", buyerCap: "3", keepArchivedDays: "90", quietHours: true, dailyTarget: "50" };
const IBAN = "PK36SCBL0000001123456702"; // the registry's example
const paths = (v: unknown) => generalSchema.safeParse(v).error?.issues.map((i) => i.path.join(".")) ?? [];

describe("bank account in General settings", () => {
  it("catches a typo in the IBAN", () => {
    expect(validIban(IBAN)).toBe(true);
    expect(validIban("PK36SCBL0000001123456703")).toBe(false);
    expect(validIban("GB82WEST12345698765432")).toBe(false);
  });

  it("is taken whole or not at all", () => {
    expect(generalSchema.parse(base).bank).toBeNull();
    expect(generalSchema.parse({ ...base, bankName: "SCB", accountTitle: "LEADS", iban: "pk36 scbl 0000 0011 2345 6702" }).bank).toEqual({ bank: "SCB", accountTitle: "LEADS", iban: IBAN });
    expect(paths({ ...base, iban: IBAN })).toEqual(["bankName", "accountTitle"]);
    expect(paths({ ...base, bankName: "SCB", accountTitle: "LEADS" })).toEqual(["iban"]);
  });
});
