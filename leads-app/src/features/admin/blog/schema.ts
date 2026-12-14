import { z } from "zod";
import { isOwnImage, isSiteLink } from "@/lib/media-url";
import { htmlText } from "@/lib/rich-text";

export const BLOG_CATEGORIES = ["Buying guide", "Market", "Neighbourhoods", "Papers & law"] as const;

export const META_MIN = 50;
export const META_MAX = 180;
export const KEYWORDS_MAX = 10;
export const KEYWORD_MAX = 40;

const line = (needed: string, max: number) => z.string().trim().min(2, needed).max(max, `At most ${max} characters`);

export const blogSchema = z.object({
  id: z.uuid().optional(),
  category: z.enum(BLOG_CATEGORIES, "Category is needed"),
  title: z.string().trim().min(8, "Write a title of at least 8 characters").max(120, "At most 120 characters"),
  slug: z.string().trim().min(3, "Slug is needed").max(80, "At most 80 characters").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Small letters, numbers and single dashes only"),
  authorName: line("Author name is needed", 80),
  seoTitle: line("SEO title is needed", 70),
  excerpt: z.string().trim().min(META_MIN, `Write at least ${META_MIN} characters`).max(META_MAX, `At most ${META_MAX} characters`),
  focusKeywords: z.array(z.string().trim().min(2, "A keyword needs 2 characters").max(KEYWORD_MAX, `At most ${KEYWORD_MAX} characters each`)).min(1, "Add at least one keyword").max(KEYWORDS_MAX, `At most ${KEYWORDS_MAX} keywords`),
  body: z.string().max(60_000, "The blog is too long").refine((v) => htmlText(v).length >= 100, "Write at least 100 characters"),
  ctaTitle: line("CTA title is needed", 40),
  ctaLink: z.string().trim().min(1, "CTA link is needed").max(300, "At most 300 characters").refine(isSiteLink, "Start with / for our own page, or https://"),
  ctaText: line("CTA text is needed", 160),
  coverUrl: z.string().trim().min(1, "Cover image is needed").max(400).refine(isOwnImage, "Upload the cover image"),
  coverAlt: line("Say what the image shows", 140),
  publishDate: z.iso.date("Choose a date"),
  publishTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
  publishNow: z.boolean(),
});
export type BlogInput = z.infer<typeof blogSchema>;
