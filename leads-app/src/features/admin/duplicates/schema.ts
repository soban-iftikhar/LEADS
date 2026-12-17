import { z } from "zod";

export const decideSchema = z.object({ id: z.uuid(), verdict: z.enum(["SAME", "DIFFERENT"]) });
export const undoSchema = z.object({ id: z.uuid() });
