import { z } from "zod";

const n = (label: string, min: number, max: number) => z.coerce.number({ error: `${label} is needed` }).int(`${label} must be a whole number`).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`);

/** A Pakistani IBAN (PK, 2 check digits, 4 letters, 16 characters) whose check digits add up, so a typo is caught before customers pay into it. */
export function validIban(iban: string): boolean {
  if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(iban)) return false;
  const digits = [...iban.slice(4), ...iban.slice(0, 4)].map((c) => parseInt(c, 36)).join("");
  return [...digits].reduce((rest, d) => (rest * 10 + Number(d)) % 97, 0) === 1;
}

const text = z.string().trim().max(80).default("");

export const generalSchema = z
  .object({
    channel: z.enum(["WA_API", "WA_LINK"]),
    deliveryDays: n("Delivery window", 7, 180),
    aiThreshold: n("Threshold", 50, 99),
    buyerCap: n("Properties per buyer", 1, 20),
    keepArchivedDays: n("Keep archived", 30, 3650),
    quietHours: z.boolean(),
    dailyTarget: n("Lead target", 1, 100_000),
    bankName: text,
    accountTitle: text,
    iban: text.transform((v) => v.replace(/\s+/g, "").toUpperCase()),
  })
  .superRefine((v, ctx) => {
    // the account is given whole or not at all
    if (!v.bankName && !v.accountTitle && !v.iban) return;
    if (!v.bankName) ctx.addIssue({ code: "custom", path: ["bankName"], message: "Bank is needed" });
    if (!v.accountTitle) ctx.addIssue({ code: "custom", path: ["accountTitle"], message: "Account title is needed" });
    if (!validIban(v.iban)) ctx.addIssue({ code: "custom", path: ["iban"], message: "That isn't a valid IBAN. It starts with PK and has 24 characters." });
  })
  .transform(({ bankName, accountTitle, iban, ...rest }) => ({ ...rest, bank: iban ? { bank: bankName, accountTitle, iban } : null }));
