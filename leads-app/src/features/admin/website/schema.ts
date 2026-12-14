import { z } from "zod";

const line = (max: number) => z.string().trim().max(max, `At most ${max} characters`);
const phoneLine = line(40).regex(/^(?:\+?[0-9][0-9 ()-]{6,})?$/, "Enter a valid phone number");
const isLink = (v: string) => v === "" || (v.startsWith("https://") && URL.canParse(v));
const link = z.string().trim().max(300, "At most 300 characters").refine(isLink, "Enter a full link that starts with https://");

export const NETWORKS = ["Facebook", "Instagram", "LinkedIn", "TikTok", "X", "YouTube"] as const;

export const websiteSchema = z.object({
  whatsapp: phoneLine,
  phone: phoneLine,
  email: z.string().trim().max(120, "At most 120 characters").refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email"),
  office: line(200),
  hours: line(80),
  Facebook: link,
  Instagram: link,
  LinkedIn: link,
  TikTok: link,
  X: link,
  YouTube: link,
});
export type WebsiteInput = z.infer<typeof websiteSchema>;
