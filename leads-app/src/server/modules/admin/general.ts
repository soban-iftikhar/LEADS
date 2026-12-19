import "server-only";
import { prisma } from "@/server/db";
import { badInput } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { setting, writeSettings } from "@/server/modules/settings/service";
import type { AdminActor } from "./guard";

/** General settings (ADMIN_BUILD 6.9): stored in config.app_settings; every change is logged. */

type BankAccount = { bank: string; accountTitle: string; iban: string };

export type GeneralSettings = {
  channel: "WA_API" | "WA_LINK";
  deliveryDays: number;
  aiThreshold: number;
  buyerCap: number;
  keepArchivedDays: number;
  quietHours: boolean;
  dailyTarget: number;
  /** Where customers send the money for a package. Null until it is set: nobody can pay. */
  bank: BankAccount | null;
};

const KEYS = {
  channel: "whatsapp.channel",
  deliveryDays: "orders.delivery_days",
  aiThreshold: "outreach.ai_threshold_pct",
  buyerCap: "outreach.buyer_monthly_cap",
  keepArchivedDays: "admin.keep_archived_days",
  quietHours: "outreach.quiet_hours",
  dailyTarget: "admin.daily_lead_target",
  bank: "payments.bank_transfer",
} as const;

const LABEL: Record<keyof GeneralSettings, (v: unknown) => string> = {
  channel: (v) => (v === "WA_LINK" ? "WhatsApp link" : "Cloud API"),
  deliveryDays: (v) => `${v} days`,
  aiThreshold: (v) => `${v}%`,
  buyerCap: (v) => `${v} a month`,
  keepArchivedDays: (v) => `${v} days`,
  quietHours: (v) => (v ? "on" : "off"),
  dailyTarget: (v) => `${v} a day`,
  bank: (v) => (v ? `${(v as BankAccount).bank} ••••${(v as BankAccount).iban.slice(-4)}` : "not set"),
};
const NAME: Record<keyof GeneralSettings, string> = {
  channel: "WhatsApp sending",
  deliveryDays: "Delivery window",
  aiThreshold: "Reply threshold",
  buyerCap: "Properties per buyer",
  keepArchivedDays: "Keep archived",
  quietHours: "Quiet hours",
  dailyTarget: "Lead target",
  bank: "Bank account",
};

export async function generalSettings(): Promise<GeneralSettings> {
  const [channel, deliveryDays, aiThreshold, buyerCap, keepArchivedDays, quietHours, dailyTarget, bank] = await Promise.all([
    setting(KEYS.channel),
    setting(KEYS.deliveryDays),
    setting(KEYS.aiThreshold),
    setting(KEYS.buyerCap),
    setting(KEYS.keepArchivedDays),
    setting(KEYS.quietHours),
    setting(KEYS.dailyTarget),
    setting(KEYS.bank),
  ]);
  return { channel, deliveryDays, aiThreshold, buyerCap, keepArchivedDays, quietHours, dailyTarget, bank };
}

const sameBank = (a: BankAccount | null, b: BankAccount | null) => a?.bank === b?.bank && a?.accountTitle === b?.accountTitle && a?.iban === b?.iban;

/** Saves what changed; one audit row with a readable line per change ("Reply threshold 70% → 75%"). */
export async function saveGeneralSettings(actor: AdminActor, next: GeneralSettings): Promise<number> {
  const current = await generalSettings();
  const changed = (Object.keys(KEYS) as (keyof GeneralSettings)[]).filter((k) => (k === "bank" ? !sameBank(current.bank, next.bank) : current[k] !== next[k]));
  // without one nobody can pay, so it is replaced, never emptied
  if (current.bank && !next.bank) throw badInput({ iban: "Customers pay into this account. Replace it instead of clearing it." });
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
