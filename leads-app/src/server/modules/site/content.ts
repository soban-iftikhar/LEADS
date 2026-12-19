import "server-only";
import { cache } from "react";
import { z } from "zod";
import { fieldSchema, type SitePage } from "@/lib/site-content/fields";
import { NETWORKS, SITE, type SiteContent, type SitePageKey } from "@/lib/site-content/pages";
import { setting, type StoredContent } from "@/server/modules/settings/service";

/**
 * The texts of the public sites (Website in the admin, DR-55, DR-65): what staff saved, or the text in
 * lib/site-content where they changed nothing. A saved value that no longer passes its check falls
 * back too, so content can't take a page down.
 */

type Values = Record<string, Record<string, unknown>>;

function merged(page: SitePage, saved: StoredContent[string] = {}): Values {
  const out: Values = {};
  for (const [key, section] of Object.entries(page.sections))
    out[key] = Object.fromEntries(
      Object.entries(section.fields).map(([name, f]) => {
        const value = saved[key]?.[name];
        const r = value === undefined ? null : fieldSchema(f).safeParse(value);
        return [name, r?.success ? r.data : f.value];
      }),
    );
  return out;
}

const stored = cache(() => setting("site.content"));
const office = cache(() => Promise.all([setting("site.contact"), setting("site.social")]));

/** One page's content. The office and social links keep their own settings, which other parts read too. */
export const siteContent = cache(async <K extends SitePageKey>(key: K): Promise<SiteContent<K>> => {
  const values = merged(SITE[key], (await stored())[key]);
  if (key === "home") {
    const [contact, social] = await office();
    values.header = { ...values.header, ...contact, social: NETWORKS.flatMap((n) => social.filter((s) => s.name === n)) };
  }
  return values as SiteContent<K>;
});

/** The same for a page that still has to open while the database is down (the seller site). */
export const siteContentOr = async <K extends SitePageKey>(key: K): Promise<SiteContent<K>> => siteContent(key).catch(() => merged(SITE[key]) as SiteContent<K>);

/** The office as the site shows it: one line for the address, one for the hours. */
export const officeDetails = cache(async () => {
  const [c] = await office();
  const line = (...parts: string[]) => parts.filter(Boolean).join(", ");
  return { phone: c.phone, whatsapp: c.whatsapp, email: c.email, office: line(c.officeName, c.office, c.city, c.country), hours: line(c.days, c.hours) };
});

export const CONTACT_KEYS = ["officeName", "email", "phone", "whatsapp", "country", "city", "office", "days", "hours"] as const;
export const socialSchema = z.array(z.object({ name: z.enum(NETWORKS), href: z.string() }));
