import "server-only";
import type { Permission } from "@/lib/access/modules";
import type { ArchivableModel } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";

/**
 * List screens whose rows can be archived: resource key -> table, the noun for messages, and the
 * permission archiving or restoring needs (DR-47).
 */
const ARCHIVABLE: Record<string, { model: ArchivableModel; noun: string; perm: Permission }> = {
  selection: { model: "masterListing", noun: "property", perm: "selection:delete" },
  areas: { model: "locality", noun: "area", perm: "settings:update" },
  listings: { model: "listing", noun: "listing", perm: "listings:delete" },
  campaigns: { model: "campaign", noun: "campaign", perm: "campaigns:delete" },
  templates: { model: "messageTemplate", noun: "template", perm: "campaigns:delete" },
  contacts: { model: "contact", noun: "contact", perm: "prospects:delete" },
  leads: { model: "lead", noun: "lead", perm: "leads:update" },
  reports: { model: "leadReport", noun: "report", perm: "reports:approve" },
  orders: { model: "order", noun: "order", perm: "packages:update" },
  payments: { model: "payment", noun: "payment", perm: "packages:update" },
  schedules: { model: "crawlSchedule", noun: "schedule", perm: "crawl:update" },
  packages: { model: "packagePlan", noun: "package", perm: "settings:update" },
  keys: { model: "apiCredential", noun: "key", perm: "settings:update" },
};

export function archivableResource(resource: string): { model: ArchivableModel; noun: string; perm: Permission } {
  const entry = Object.hasOwn(ARCHIVABLE, resource) ? ARCHIVABLE[resource] : undefined;
  if (!entry) throw notFound("That list can't archive rows.");
  return entry;
}
