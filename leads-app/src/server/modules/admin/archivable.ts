import "server-only";
import type { ArchivableModel } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";

/** List screens whose rows can be archived: resource key -> table and the noun for messages. */
const ARCHIVABLE: Record<string, { model: ArchivableModel; noun: string }> = {
  selection: { model: "masterListing", noun: "property" },
  areas: { model: "locality", noun: "area" },
  listings: { model: "listing", noun: "listing" },
  campaigns: { model: "campaign", noun: "campaign" },
  templates: { model: "messageTemplate", noun: "template" },
  contacts: { model: "contact", noun: "contact" },
  leads: { model: "lead", noun: "lead" },
  reports: { model: "leadReport", noun: "report" },
  orders: { model: "order", noun: "order" },
  payments: { model: "payment", noun: "payment" },
  schedules: { model: "crawlSchedule", noun: "schedule" },
  packages: { model: "packagePlan", noun: "package" },
  keys: { model: "apiCredential", noun: "key" },
};

export function archivableResource(resource: string): { model: ArchivableModel; noun: string } {
  const entry = Object.hasOwn(ARCHIVABLE, resource) ? ARCHIVABLE[resource] : undefined;
  if (!entry) throw notFound("That list can't archive rows.");
  return entry;
}
