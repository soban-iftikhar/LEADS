import { z } from "zod";

/** Yes or no on one waiting record (ReviewDialog). */
export const decisionSchema = z.object({ id: z.uuid(), note: z.string().trim().max(300).default("") });
/** The same, when a reason has to be given. */
export const reasonSchema = decisionSchema.extend({ note: z.string().trim().min(3, "Write a short reason").max(300) });
