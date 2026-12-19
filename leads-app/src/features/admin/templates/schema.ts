import { z } from "zod";

const BUYER = ["buyer_name", "listing_title", "area", "city", "price", "size", "link"];
/** What the outreach worker can fill in (python-service leads/messaging/templates.py, leads/agents/prospect.py). */
const PLACEHOLDERS = { BUYER_CAMPAIGN: BUYER, FOLLOW_UP: BUYER, PROSPECT_SELLER: ["seller_name", "buyer_name", "listing_title", "area", "city", "price"] } as const satisfies Record<string, readonly string[]>;

const unknownIn = (body: string, purpose: keyof typeof PLACEHOLDERS) =>
  [...new Set([...body.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]!))].filter((name) => !(PLACEHOLDERS[purpose] as readonly string[]).includes(name));

export const templateSchema = z
  .object({
    id: z.uuid().optional(),
    key: z.string().trim().regex(/^[a-z0-9_]{3,60}$/, "Use 3–60 lowercase letters, digits or _"),
    purpose: z.enum(["BUYER_CAMPAIGN", "PROSPECT_SELLER", "FOLLOW_UP"]),
    language: z.enum(["EN", "ROMAN_UR"]),
    body: z.string().trim().min(10, "Message is needed").max(1024, "WhatsApp templates hold up to 1024 characters"),
    waTemplateName: z.string().trim().max(120).optional(),
    metaStatus: z.enum(["PENDING", "APPROVED", "REJECTED"]),
  })
  .superRefine((t, ctx) => {
    // one the worker doesn't know would go out as a gap in the sentence
    const unknown = unknownIn(t.body, t.purpose);
    if (unknown.length) ctx.addIssue({ code: "custom", path: ["body"], message: `We can't fill in ${unknown.map((n) => `{{${n}}}`).join(", ")} for this message` });
    if (t.metaStatus === "APPROVED" && !t.waTemplateName) ctx.addIssue({ code: "custom", path: ["waTemplateName"], message: "An approved template needs its name in WhatsApp Manager" });
  });
