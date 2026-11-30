import { z } from "zod";

export const teamSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(80),
  email: z.email("Enter a valid email").max(255).optional(),
  role: z.enum(["SUPER_ADMIN", "REVIEWER", "OPERATOR"]),
});
