import { z } from "zod";
import { PANEL_KINDS } from "@/lib/access/modules";

const optional = (max: number) => z.string().trim().max(max, `At most ${max} characters`).optional();

export const userSchema = z.object({
  id: z.uuid().optional(),
  kind: z.enum(PANEL_KINDS).optional(),
  name: z.string().trim().min(2, "Full name is needed").max(80),
  email: z.email("Enter a valid email").max(255).optional(),
  agencyName: optional(80),
  officeAddress: optional(200),
  officePhone: z
    .string()
    .trim()
    .regex(/^(?:\+?[0-9][0-9 ()-]{6,19})?$/, "Enter a valid phone number")
    .optional(),
  officeHours: optional(80),
});

export const userIdSchema = z.object({ id: z.uuid() });
export const rejectSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(3, "Write a short reason").max(300) });
/** module -> actions; unknown names are dropped by normalizeGrants on the server. */
export const permissionsSchema = z.object({ id: z.uuid(), grants: z.record(z.string().max(40), z.array(z.string().max(40)).max(20)) });
