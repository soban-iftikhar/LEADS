import { z } from "zod";

export const contactSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(80),
  phone: z.string().trim().max(20).optional(),
  type: z.enum(["buyer", "seller"]).optional(),
  status: z.enum(["ok", "dnc"]),
});
