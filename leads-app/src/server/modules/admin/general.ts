import "server-only";
import { prisma } from "@/server/db";
import { audit } from "@/server/modules/audit/service";
import { setting, writeSettings } from "@/server/modules/settings/service";
import type { AdminActor } from "./guard";

/** General settings (ADMIN_BUILD 6.9): stored in config.app_settings; every change is logged. */

export type GeneralSettings = {
  channel: "WA_API" | "WA_LINK";
  deliveryDays: number;
  aiThreshold: number;
  buyerCap: number;
  keepArchivedDays: number;
  quietHours: boolean;
  dailyTarget: number;
};

const KEYS = {
  channel: "whatsapp.channel",
  deliveryDays: "orders.delivery_days",
  aiThreshold: "outreach.ai_threshold_pct",
  buyerCap: "outreach.buyer_monthly_cap",
  keepArchivedDays: "admin.keep_archived_days",
  quietHours: "outreach.quiet_hours",
  dailyTarget: "admin.daily_lead_target",
} as const;

const LABEL: Record<keyof GeneralSettings, (v: unknown) => string> = {
  channel: (v) => (v === "WA_LINK" ? "WhatsApp link" : "Cloud API"),
  deliveryDays: (v) => `${v} days`,
  aiThreshold: (v) => `${v}%`,
  buyerCap: (v) => `${v} a month`,
  keepArchivedDays: (v) => `${v} days`,
  quietHours: (v) => (v ? "on" : "off"),
  dailyTarget: (v) => `${v} a day`,
};
const NAME: Record<keyof GeneralSettings, string> = {
  channel: "WhatsApp sending",
  deliveryDays: "Delivery window",
  aiThreshold: "Reply threshold",
  buyerCap: "Properties per buyer",
  keepArchivedDays: "Keep archived",
  quietHours: "Quiet hours",
  dailyTarget: "Lead target",
};

export async function generalSettings(): Promise<GeneralSettings> {
  const [channel, deliveryDays, aiThreshold, buyerCap, keepArchivedDays, quietHours, dailyTarget] = await Promise.all([
    setting(KEYS.channel),
    setting(KEYS.deliveryDays),
    setting(KEYS.aiThreshold),
    setting(KEYS.buyerCap),
    setting(KEYS.keepArchivedDays),
    setting(KEYS.quietHours),
    setting(KEYS.dailyTarget),
  ]);
  return { channel, deliveryDays, aiThreshold, buyerCap, keepArchivedDays, quietHours, dailyTarget };
}

/** Saves what changed; one audit row with a readable line per change ("Reply threshold 70% → 75%"). */
export async function saveGeneralSettings(actor: AdminActor, next: GeneralSettings): Promise<number> {
  const current = await generalSettings();
  const changed = (Object.keys(KEYS) as (keyof GeneralSettings)[]).filter((k) => current[k] !== next[k]);
  if (!changed.length) return 0;
  await prisma.$transaction(async (tx) => {
    await writeSettings(tx, Object.fromEntries(changed.map((k) => [KEYS[k], next[k]])), actor.id);
    await audit(tx, {
      actorId: actor.id,
      action: "settings.updated",
      entity: "appSetting",
      before: Object.fromEntries(changed.map((k) => [KEYS[k], current[k]])),
      after: Object.fromEntries(changed.map((k) => [KEYS[k], next[k]])),
      summary: changed.map((k) => `${NAME[k]} ${LABEL[k](current[k])} → ${LABEL[k](next[k])}`).join(" · "),
      ip: actor.ip,
    });
  });
  return changed.length;
}
