import { z } from "zod";

export const memberSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Name is needed").max(80),
  email: z.email("Enter a valid email").max(120),
  roleId: z.uuid("Pick a role"),
  status: z.enum(["active", "off"]),
});
export type MemberForm = z.infer<typeof memberSchema>;

/** Shown once after a member is added. */
export type NewMemberSecrets = { email: string; password: string; totpUri: string };
