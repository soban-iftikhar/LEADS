import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { DEFAULT_THEME, themeProblems, type BrandTheme } from "@/lib/brand-theme";
import { prisma } from "@/server/db";
import { DEFAULT_QUALITY, type QualityRules } from "@/server/modules/listings/rules";

export type StoredContent = Record<string, Record<string, Record<string, unknown>>>;

const color = z.string().regex(/^#[0-9A-F]{6}$/);

/**
 * Typed reads of `config.app_settings` (values an admin changes without a deploy). A missing or
 * malformed value falls back to the default, so a bad edit can't take a page down.
 */
const SETTINGS = {
  "listings.quality": {
    schema: z.object({ minPhotos: z.number().int().min(1).max(30), minDescription: z.number().int().min(0).max(2000) }),
    fallback: DEFAULT_QUALITY satisfies QualityRules,
  },
  "payments.bank_transfer": {
    schema: z.object({ bank: z.string().min(1), accountTitle: z.string().min(1), iban: z.string().min(1) }).nullable(),
    fallback: null as { bank: string; accountTitle: string; iban: string } | null,
  },
  "leads.report_window_days": { schema: z.number().int().min(1).max(60), fallback: 7 },
  // project rule 9: most different properties one buyer is sent per month
  "outreach.buyer_monthly_cap": { schema: z.number().int().min(1).max(20), fallback: 3 },
  // project rule 9: one MessageChannel, picked here
  "whatsapp.channel": { schema: z.enum(["WA_API", "WA_LINK"]), fallback: "WA_API" as "WA_API" | "WA_LINK" },
  // below this confidence a person checks the reply (Replies inbox)
  "outreach.ai_threshold_pct": { schema: z.number().int().min(50).max(99), fallback: 75 },
  // no messages 10 pm – 9 am Karachi time
  "outreach.quiet_hours": { schema: z.boolean(), fallback: true },
  // missed leads are paid back after this many days
  "orders.delivery_days": { schema: z.number().int().min(7).max(180), fallback: 60 },
  // archived admin records are kept at least this long
  "admin.keep_archived_days": { schema: z.number().int().min(30).max(3650), fallback: 365 },
  // admin overview: leads the team aims to deliver per day, across both cities
  "admin.daily_lead_target": { schema: z.number().int().min(1).max(100_000), fallback: 20 },
  // property page: compare the price with the area's daily medians; off while those are not real data
  "site.price_compare": { schema: z.boolean(), fallback: true },
  // buyer site top bar and footer: links to the company's own social pages (no integration, plain links)
  "site.social": {
    schema: z.array(z.object({ name: z.enum(["Facebook", "Instagram", "LinkedIn", "TikTok", "X", "YouTube"]), href: z.string().url().startsWith("https://") })).max(6),
    fallback: [] as { name: "Facebook" | "Instagram" | "LinkedIn" | "TikTok" | "X" | "YouTube"; href: string }[],
  },
  // buyer site top bar, footer and contact page: support channels; an empty value is not shown
  "site.contact": {
    schema: z.object({
      whatsapp: z.string().max(40),
      phone: z.string().max(40),
      email: z.string().max(120),
      office: z.string().max(200),
      hours: z.string().max(80),
      officeName: z.string().max(80).default(""),
      country: z.string().max(60).default(""),
      city: z.string().max(60).default(""),
      days: z.string().max(60).default(""),
    }),
    fallback: { whatsapp: "", phone: "", email: "", office: "", hours: "", officeName: "", country: "", city: "", days: "" } as Record<"whatsapp" | "phone" | "email" | "office" | "hours" | "officeName" | "country" | "city" | "days", string>,
  },
  // texts of the public sites that staff changed: page > section > field (lib/site-content); the rest shows its original
  "site.content": { schema: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))), fallback: {} as StoredContent },
  // the two colours of every site and the panel (lib/brand-theme); a pair that would break a page counts as malformed
  "site.theme": { schema: z.object({ primary: color, secondary: color }).refine((t) => !Object.keys(themeProblems(t)).length), fallback: DEFAULT_THEME as BrandTheme },
} as const;

export type SettingKey = keyof typeof SETTINGS;
type Key = SettingKey;
type Value<K extends Key> = (typeof SETTINGS)[K]["fallback"];

export async function setting<K extends Key>(key: K, db: Prisma.TransactionClient = prisma): Promise<Value<K>> {
  const row = await db.appSetting.findUnique({ where: { key } });
  if (!row) return SETTINGS[key].fallback;
  const parsed = SETTINGS[key].schema.safeParse(row.value);
  if (!parsed.success) {
    console.warn(`[settings] ${key} is malformed; using the default`);
    return SETTINGS[key].fallback;
  }
  return parsed.data as Value<K>;
}

/** Write settings (validated by the same schemas as the reads). Returns the old values. */
export async function writeSettings(db: Prisma.TransactionClient, values: Partial<{ [K in Key]: Value<K> }>, actorId: string): Promise<Partial<Record<Key, unknown>>> {
  const before: Partial<Record<Key, unknown>> = {};
  for (const [key, value] of Object.entries(values) as [Key, unknown][]) {
    const parsed = SETTINGS[key].schema.parse(value) as Prisma.InputJsonValue;
    const row = await db.appSetting.findUnique({ where: { key } });
    before[key] = row?.value ?? SETTINGS[key].fallback;
    await db.appSetting.upsert({ where: { key }, create: { key, value: parsed, updatedById: actorId }, update: { value: parsed, updatedById: actorId } });
  }
  return before;
}
