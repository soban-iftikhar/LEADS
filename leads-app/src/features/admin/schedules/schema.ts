import { z } from "zod";

export const scheduleSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(60),
  portals: z.string().regex(/^[a-z0-9,-]*$/).max(200),
  target: z.string().trim().min(2, "What is needed").max(120),
  repeat: z.enum(["EVERY_2H", "EVERY_3H", "EVERY_6H", "DAILY_3AM"]),
  status: z.enum(["on", "off"]),
});
