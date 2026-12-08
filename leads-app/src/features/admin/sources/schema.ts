import { z } from "zod";

export const sourceSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(2, "Portal is needed").max(40),
  status: z.enum(["on", "off"]),
  requestsPerMinute: z.coerce.number().int().min(1, "At least 1 a minute").max(120, "At most 120 a minute"),
});
