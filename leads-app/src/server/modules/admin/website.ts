import "server-only";
import type { WebsiteChanges } from "@/features/admin/website/schema";
import { sectionSchema, type SitePage } from "@/lib/site-content/fields";
import { SITE, SITE_KEYS, type SitePageKey } from "@/lib/site-content/pages";
import { prisma } from "@/server/db";
import { badInput, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { setting, writeSettings, type StoredContent } from "@/server/modules/settings/service";
import { CONTACT_KEYS, siteContent, socialSchema } from "@/server/modules/site/content";
import type { AdminActor } from "./guard";

/** Website Settings (DR-55): every text of the buyer and seller sites, by page and section. */

export type WebsiteValues = Record<SitePageKey, Record<string, Record<string, unknown>>>;

export async function websiteValues(): Promise<WebsiteValues> {
  return Object.fromEntries(await Promise.all(SITE_KEYS.map(async (k) => [k, await siteContent(k)]))) as WebsiteValues;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function saveWebsite(actor: AdminActor, changes: WebsiteChanges): Promise<void> {
  const checked = changes.map(({ page, section, values }) => {
    const def = (SITE[page] as SitePage).sections;
    const s = Object.hasOwn(def, section) ? def[section] : undefined;
    if (!s) throw notFound("We couldn't find that part of the website.");
    const r = sectionSchema(s).safeParse(values);
    if (!r.success) throw badInput(Object.fromEntries(r.error.issues.map((i) => [[page, section, ...i.path].join("."), i.message])));
    return { page, section, fields: s.fields, label: `${SITE[page].label} > ${s.label}`, values: r.data as Record<string, unknown> };
  });

  await prisma.$transaction(async (tx) => {
    // one at a time, so two people saving different pages can't undo each other
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('site.content'))`;
    const content: StoredContent = structuredClone(await setting("site.content", tx));
    for (const { page, section, fields, values } of checked) {
      if (page === "home" && section === "header") {
        const contact = Object.fromEntries(CONTACT_KEYS.map((k) => [k, String(values[k] ?? "")])) as Record<(typeof CONTACT_KEYS)[number], string>;
        await writeSettings(tx, { "site.contact": contact, "site.social": socialSchema.parse(values.social) }, actor.id);
        for (const k of [...CONTACT_KEYS, "social"]) delete values[k];
      }
      // only what differs is stored, so an improved original still reaches the site
      const own = Object.fromEntries(Object.entries(values).filter(([k, v]) => !same(v, fields[k]?.value)));
      const sections = { ...content[page] };
      if (Object.keys(own).length) sections[section] = own;
      else delete sections[section];
      content[page] = sections;
    }
    await writeSettings(tx, { "site.content": content }, actor.id);
    const labels = checked.map((c) => c.label);
    await audit(tx, { actorId: actor.id, action: "settings.updated", entity: "appSetting", after: { sections: labels }, summary: `Website changed: ${labels.join(", ")}`, ip: actor.ip });
  });
}
