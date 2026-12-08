import { z } from "zod";

export const packageSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(40),
  tagline: z.string().trim().max(80).optional(),
  leadCount: z.coerce.number({ error: "Leads is needed" }).int().min(1, "At least 1 lead").max(10_000),
  pricePkr: z.coerce.number({ error: "Price is needed" }).int().min(100, "Price is needed").max(100_000_000),
  status: z.enum(["sale", "hidden"]),
});
