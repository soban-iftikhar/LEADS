import { z } from "zod";

export const templateSchema = z.object({
  id: z.uuid().optional(),
  key: z.string().trim().regex(/^[a-z0-9_]{3,60}$/, "Use 3–60 lowercase letters, digits or _"),
  purpose: z.enum(["BUYER_CAMPAIGN", "PROSPECT_SELLER", "FOLLOW_UP", "FORM_LINK", "LEAD_DELIVERED"]),
  language: z.enum(["EN", "ROMAN_UR"]),
  body: z.string().trim().min(10, "Message is needed").max(1024, "WhatsApp templates hold up to 1024 characters"),
  waTemplateName: z.string().trim().max(120).optional(),
  metaStatus: z.enum(["PENDING", "APPROVED", "REJECTED"]),
});
