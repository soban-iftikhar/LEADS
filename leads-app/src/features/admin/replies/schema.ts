import { z } from "zod";
import { MEANING_OPTIONS, SELLER_OPTIONS, type MeaningValue } from "./meanings";

export const decideSchema = z.object({ messageId: z.uuid(), meaning: z.enum([...new Set([...MEANING_OPTIONS, ...SELLER_OPTIONS].map((o) => o.value))] as [MeaningValue, ...MeaningValue[]]) });
export const undoSchema = z.object({ messageId: z.uuid() });
