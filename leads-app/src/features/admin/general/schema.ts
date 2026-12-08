import { z } from "zod";

const n = (label: string, min: number, max: number) => z.coerce.number({ error: `${label} is needed` }).int(`${label} must be a whole number`).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`);

export const generalSchema = z.object({
  channel: z.enum(["WA_API", "WA_LINK"]),
  deliveryDays: n("Delivery window", 7, 180),
  aiThreshold: n("Threshold", 50, 99),
  buyerCap: n("Properties per buyer", 1, 20),
  keepArchivedDays: n("Keep archived", 30, 3650),
  quietHours: z.boolean(),
  dailyTarget: n("Lead target", 1, 100_000),
});
