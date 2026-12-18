import { z } from "zod";
import { PANEL_KINDS } from "@/lib/access/modules";
import { officeFields } from "@/server/modules/auth/schema";

const optional = (max: number) => z.string().trim().max(max, `At most ${max} characters`).optional();

export const userSchema = z.object({
  id: z.uuid().optional(),
  kind: z.enum(PANEL_KINDS).optional(),
  name: z.string().trim().min(2, "Full name is needed").max(80),
  // empty on edit keeps the current address
  email: z.union([z.literal("").transform(() => undefined), z.email("Enter a valid email").max(255)]).optional(),
  agencyName: optional(80),
  ...officeFields,
});

export const userIdSchema = z.object({ id: z.uuid() });
/** module -> actions; unknown names are dropped by normalizeGrants on the server. */
export const permissionsSchema = z.object({ id: z.uuid(), grants: z.record(z.string().max(40), z.array(z.string().max(40)).max(20)) });
