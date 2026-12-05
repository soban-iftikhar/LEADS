import "server-only";
import { unstable_cache, revalidatePath, revalidateTag } from "next/cache";
import type { z } from "zod";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import {
  brandingSchema,
  contactSchema,
  DEFAULT_BRANDING,
  DEFAULT_CONTACT,
  DEFAULT_HOMEPAGE,
  homepageSchema,
  type Branding,
  type Contact,
  type Homepage,
  type PageForm,
} from "@/lib/site/content";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import type { AdminActor } from "@/server/modules/admin/guard";
import { audit } from "@/server/modules/audit/service";

/**
 * Website content (Admin > Website). Public pages read it through one cached call per render;
 * every save expires the "site" tag and the public paths, so edits show on the next request.
 */

export const SITE_TAG = "site";

const CONTENT = {
  "site.branding": { schema: brandingSchema, fallback: DEFAULT_BRANDING },
  "site.contact": { schema: contactSchema, fallback: DEFAULT_CONTACT },
  "site.homepage": { schema: homepageSchema, fallback: DEFAULT_HOMEPAGE },
} as const;
type ContentKey = keyof typeof CONTENT;

export type SiteContent = { branding: Branding; contact: Contact; homepage: Homepage; footerPages: { title: string; slug: string }[] };

function parse<K extends ContentKey>(key: K, raw: unknown): (typeof CONTENT)[K]["fallback"] {
  const { schema, fallback } = CONTENT[key];
  // fields added after a value was saved come from the default; a broken value falls back whole
  const merged = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...fallback, ...(raw as object) } : fallback;
  const r = (schema as z.ZodType).safeParse(merged);
  if (!r.success) console.warn(`[site] ${key} is malformed; using the default`);
  return (r.success ? r.data : fallback) as (typeof CONTENT)[K]["fallback"];
}

async function load(): Promise<SiteContent> {
  const [rows, pages] = await Promise.all([
    prisma.appSetting.findMany({ where: { key: { in: Object.keys(CONTENT) } } }),
    prisma.sitePage.findMany({ where: { published: true, showInFooter: true, archivedAt: null }, orderBy: [{ sortOrder: "asc" }, { title: "asc" }], select: { title: true, slug: true } }),
  ]);
  const get = (k: ContentKey) => rows.find((r) => r.key === k)?.value;
  return { branding: parse("site.branding", get("site.branding")), contact: parse("site.contact", get("site.contact")), homepage: parse("site.homepage", get("site.homepage")), footerPages: pages };
}

const cached = unstable_cache(load, ["site-content"], { tags: [SITE_TAG], revalidate: 300 });

/** For public pages: never throws; with the database down the site shows its default copy. */
export async function siteContent(): Promise<SiteContent> {
  try {
    return await cached();
  } catch (e) {
    console.error("[site] content unavailable, using defaults:", e);
    return { branding: DEFAULT_BRANDING, contact: DEFAULT_CONTACT, homepage: DEFAULT_HOMEPAGE, footerPages: [] };
  }
}

/** For the admin forms: the current values, uncached. */
export const siteContentFresh = load;

/** Public pages re-read the content on their next request. */
export function expireSite(paths: string[] = []): void {
  revalidateTag(SITE_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  for (const p of paths) revalidatePath(p);
}

export async function saveContent<K extends ContentKey>(actor: AdminActor, key: K, value: z.infer<(typeof CONTENT)[K]["schema"]>): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const before = await tx.appSetting.findUnique({ where: { key } });
    const json = value as Prisma.InputJsonValue;
    await tx.appSetting.upsert({ where: { key }, create: { key, value: json, updatedById: actor.id }, update: { value: json, updatedById: actor.id } });
    await audit(tx, { actorId: actor.id, action: "site.updated", entity: "app_setting", entityId: null, before: (before?.value ?? undefined) as Prisma.InputJsonValue | undefined, after: json, summary: `Edited website ${key.replace("site.", "")}`, ip: actor.ip });
  });
  expireSite();
}

// ---------------------------------------------------------------- pages

const pageWhere = (p: ListParams): Prisma.SitePageWhereInput => ({
  ...archiveScope(p.tab),
  ...(p.tab === "published" ? { published: true } : p.tab === "draft" ? { published: false } : {}),
  ...(p.q ? { OR: [{ title: { contains: p.q, mode: "insensitive" } }, { slug: { contains: p.q, mode: "insensitive" } }] } : {}),
});

const PAGE_SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.SitePageOrderByWithRelationInput> = {
  title: (d) => ({ title: d }),
  updated: (d) => ({ updatedAt: d }),
};

export async function listPages(p: ListParams, take?: number): Promise<ListResult> {
  const where = pageWhere(p);
  const [rows, total, all, published, draft, archived] = await Promise.all([
    prisma.sitePage.findMany({ where, orderBy: orderFor(p.sort, PAGE_SORTS, { sortOrder: "asc" }, { id: "asc" }), ...pageWindow(p.page, take) }),
    prisma.sitePage.count({ where }),
    prisma.sitePage.count({ where: pageWhere({ ...p, tab: "all" }) }),
    prisma.sitePage.count({ where: pageWhere({ ...p, tab: "published" }) }),
    prisma.sitePage.count({ where: pageWhere({ ...p, tab: "draft" }) }),
    prisma.sitePage.count({ where: pageWhere({ ...p, tab: "archived" }) }),
  ]);
  return {
    total,
    counts: { all, published, draft, archived },
    rows: rows.map((r): Row => ({
      id: r.id,
      archived: !!r.archivedAt,
      cells: {
        title: { a: r.title, b: `/${r.slug}` },
        status: r.published ? { label: "Published", tone: "ok" } : { label: "Draft", tone: "neutral" },
        footer: r.showInFooter ? "Yes" : "No",
        updated: r.updatedAt.toISOString().slice(0, 10),
      },
      values: { title: r.title, slug: r.slug, body: r.body, status: r.published ? "published" : "draft", footer: r.showInFooter ? "yes" : "no", seoTitle: r.seoTitle ?? "", seoDescription: r.seoDescription ?? "" },
    })),
  };
}

export async function savePage(actor: AdminActor, input: PageForm): Promise<{ created: boolean }> {
  const clash = await prisma.sitePage.findFirst({ where: { slug: input.slug, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) throw conflict("Another page already uses this web address.", { slug: "Another page already uses this web address." });
  const data = {
    title: input.title, slug: input.slug, body: input.body, published: input.status === "published", showInFooter: input.footer === "yes",
    seoTitle: input.seoTitle || null, seoDescription: input.seoDescription || null, updatedById: actor.id,
  };
  const created = await prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.sitePage.findUnique({ where: { id: input.id }, select: { slug: true, title: true, published: true } });
      if (!before) throw notFound("We couldn't find that page.");
      await tx.sitePage.update({ where: { id: input.id }, data });
      await audit(tx, { actorId: actor.id, action: "page.updated", entity: "site_page", entityId: input.id, before, after: { slug: data.slug, title: data.title, published: data.published }, summary: `Edited page /${data.slug}`, ip: actor.ip });
      return false;
    }
    const row = await tx.sitePage.create({ data });
    await audit(tx, { actorId: actor.id, action: "page.created", entity: "site_page", entityId: row.id, after: { slug: data.slug, title: data.title }, summary: `Added page /${data.slug}`, ip: actor.ip });
    return true;
  });
  expireSite([`/${input.slug}`]);
  return { created };
}

/** A published page for the public route, or null. */
export async function publishedPage(slug: string) {
  return prisma.sitePage.findFirst({ where: { slug, published: true, archivedAt: null }, select: { title: true, body: true, seoTitle: true, seoDescription: true, updatedAt: true } });
}
