import { z } from "zod";

export const apiKeySchema = z.object({
  id: z.uuid().optional(),
  service: z.enum(["gemini", "whatsapp", "resend", "cloudinary", "safepay", "crawler_proxy", "google_maps"]),
  label: z.string().trim().min(2, "Service is needed").max(60),
  purpose: z.string().trim().min(2, "Used for is needed").max(80),
  key: z.string().trim().max(500).optional(),
});
