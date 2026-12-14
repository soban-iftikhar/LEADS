import "server-only";
import { NETWORKS, type WebsiteInput } from "@/features/admin/website/schema";
import { prisma } from "@/server/db";
import { audit } from "@/server/modules/audit/service";
import { setting, writeSettings } from "@/server/modules/settings/service";
import type { AdminActor } from "./guard";

/** Contact details and social links shown on the buyer site (its Contact page and footer). */

export async function websiteDetails(): Promise<WebsiteInput> {
  const [contact, social] = await Promise.all([setting("site.contact"), setting("site.social")]);
  const links = Object.fromEntries(NETWORKS.map((n) => [n, social.find((s) => s.name === n)?.href ?? ""])) as Record<(typeof NETWORKS)[number], string>;
  return { ...contact, ...links };
}

export async function saveWebsiteDetails(actor: AdminActor, next: WebsiteInput): Promise<number> {
  const before = await websiteDetails();
  const changed = (Object.keys(before) as (keyof WebsiteInput)[]).filter((k) => before[k] !== next[k]);
  if (!changed.length) return 0;
  const { whatsapp, phone, email, office, hours } = next;
  await prisma.$transaction(async (tx) => {
    await writeSettings(tx, { "site.contact": { whatsapp, phone, email, office, hours }, "site.social": NETWORKS.filter((n) => next[n]).map((name) => ({ name, href: next[name] })) }, actor.id);
    await audit(tx, { actorId: actor.id, action: "settings.updated", entity: "appSetting", summary: `Website details changed: ${changed.join(", ")}`, ip: actor.ip });
  });
  return changed.length;
}
