import { z } from "zod";
import { MEANING_OPTIONS, type MeaningValue } from "./meanings";

export const decideSchema = z.object({ messageId: z.uuid(), meaning: z.enum(MEANING_OPTIONS.map((o) => o.value) as [MeaningValue, ...MeaningValue[]]) });
export const undoSchema = z.object({ messageId: z.uuid() });
