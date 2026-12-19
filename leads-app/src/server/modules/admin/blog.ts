import "server-only";
import type { Prisma } from "@prisma/client";
import { dateAndTime, karachiTime, publishState } from "@/features/admin/blog/publish";
import { BLOG_CATEGORIES, type BlogInput } from "@/features/admin/blog/schema";
import { articleHtml } from "@/features/buyer/article";
import { can } from "@/lib/access/modules";
import { pageWindow, shortRef, type ListParams, type ListResult, type RecordDetails, type Row, type StatSet } from "@/lib/admin/resource";
import { siteUrl } from "@/lib/sites";
import { cleanHtml, htmlText } from "@/lib/rich-text";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { filterWhere, has, oneOf, refSearch, when, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, startOfMonth, tabCounts } from "./lists";

/** Articles of the buyer site (Blog in the admin, DR-50, DR-55, DR-65), app.blog_posts. */

const FILTERS: FilterMap<Prisma.BlogPostWhereInput> = { category: (v) => when(oneOf(v, BLOG_CATEGORIES), (category) => ({ category })) };

const where = (p: ListParams, tab = p.tab): Prisma.BlogPostWhereInput => ({
  AND: [
    archiveScope(tab),
    tab === "published" ? { published: true, publishedAt: { lte: new Date() } } : tab === "scheduled" ? { published: true, publishedAt: { gt: new Date() } } : tab === "draft" ? { published: false } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ title: has(p.q) }, { authorName: has(p.q) }, { excerpt: has(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.BlogPostOrderByWithRelationInput> = {
  title: (d) => ({ title: d }),
  category: (d) => ({ category: d }),
  author: (d) => ({ authorName: d }),
  published: (d) => ({ publishedAt: { sort: d, nulls: "last" } }),
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
const stamp = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });

export async function listArticles(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.blogPost.findMany({ where: where(p), orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }), ...pageWindow(p, take) }),
    prisma.blogPost.count({ where: where(p) }),
    tabCounts(["all", "published", "scheduled", "draft", "archived"], (t) => prisma.blogPost.count({ where: where(p, t) })),
  ]);
  const now = new Date();
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("BL", r.id),
          title: r.title,
          category: r.category,
          author: r.authorName,
          keywords: r.focusKeywords.join(", ") || null,
          published: !r.published || !r.publishedAt ? null : r.publishedAt > now ? `Goes live ${stamp.format(r.publishedAt)}` : day.format(r.publishedAt),
          slug: `/blog/${r.slug}`,
          status: r.published ? { label: "Published", tone: "ok" } : { label: "Draft", tone: "neutral" },
        },
        toggle: { on: r.published, confirm: { title: "Take this blog off the website?", text: "It goes back to a draft. You can publish it again at any time.", label: "Make it a draft" } },
      }),
    ),
  };
}

export async function articleDetails(id: string): Promise<RecordDetails> {
  const r = await prisma.blogPost.findUnique({ where: { id } });
  if (!r) throw notFound("We couldn't find that blog.");
  return {
    lines: [
      { label: "SEO title", value: r.seoTitle ?? r.title },
      { label: "Meta description", value: r.excerpt },
      ...(r.ctaTitle ? [{ label: "Call to action", value: `${r.ctaText} [${r.ctaTitle}] ${r.ctaLink}` }] : []),
    ],
    body: { label: "Blog content", text: htmlText(articleHtml(r.body)) },
    images: r.coverUrl ? [r.coverUrl] : [],
    link: r.published && r.publishedAt && r.publishedAt <= new Date() && !r.archivedAt ? { label: "Open on the website", href: siteUrl("buyer", `/blog/${r.slug}`) } : undefined,
  };
}

export async function setArticlesPublished(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    // the first publish sets the date; publishing again keeps it
    if (on) await tx.blogPost.updateMany({ where: { id: { in: ids }, publishedAt: null }, data: { publishedAt: new Date() } });
    const { count } = await tx.blogPost.updateMany({ where: { id: { in: ids }, published: !on }, data: { published: on } });
    if (count) await audit(tx, { actorId: actor.id, action: "blog.updated", entity: "blogPost", entityId: ids.length === 1 ? ids[0] : null, after: { ids, published: on }, summary: `${on ? "Published" : "Unpublished"} ${count === 1 ? "a blog" : `${count} blogs`}`, ip: actor.ip });
    return count;
  });
}

/** A blog as the form holds it, or the empty form. */
export async function blogForm(id: string): Promise<{ values: BlogInput; state: "live" | "scheduled" | "draft" }> {
  const r = await prisma.blogPost.findFirst({ where: { id, ...notArchived() } });
  if (!r) throw notFound("We couldn't find that blog.");
  const live = r.published && !!r.publishedAt && r.publishedAt <= new Date();
  return {
    state: live ? "live" : r.published ? "scheduled" : "draft",
    values: {
      id: r.id,
      category: BLOG_CATEGORIES.find((c) => c === r.category) ?? BLOG_CATEGORIES[0],
      title: r.title,
      slug: r.slug,
      authorName: r.authorName,
      seoTitle: r.seoTitle ?? r.title.slice(0, 70),
      excerpt: r.excerpt,
      focusKeywords: r.focusKeywords,
      body: articleHtml(r.body),
      ctaTitle: r.ctaTitle ?? "",
      ctaLink: r.ctaLink ?? "",
      ctaText: r.ctaText ?? "",
      coverUrl: r.coverUrl ?? "",
      coverAlt: r.coverAlt ?? "",
      ...dateAndTime(r.publishedAt ?? new Date()),
      publishNow: live,
    },
  };
}

export async function saveArticle(actor: AdminActor, { id, publishDate, publishTime, publishNow, ...input }: BlogInput): Promise<string> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const before = id ? await tx.blogPost.findFirst({ where: { id, ...notArchived() }, select: { published: true, publishedAt: true } }) : null;
    if (id && !before) throw notFound("We couldn't find that blog.");
    if (await tx.blogPost.findFirst({ where: { slug: input.slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } })) throw conflict("Another blog has this slug.", { slug: "Another blog has this slug" });
    const state = publishState({ now, at: karachiTime(publishDate, publishTime), ticked: publishNow, before, mayPublish: can(actor.grants, "blog", "publish") });
    if (!state) throw badInput({ publishDate: "Choose a later date, or tick Publish immediately" });
    const data = { ...input, focusKeywords: [...new Set(input.focusKeywords)], body: cleanHtml(input.body), ...state };
    const row = id ? await tx.blogPost.update({ where: { id }, data, select: { id: true } }) : await tx.blogPost.create({ data, select: { id: true } });
    await audit(tx, { actorId: actor.id, action: id ? "blog.updated" : "blog.created", entity: "blogPost", entityId: row.id, after: { title: data.title, slug: data.slug, ...state }, summary: `${id ? "Edited" : "Added"} blog "${data.title}"`, ip: actor.ip });
    if (!state.published) return "Saved as a draft";
    return state.publishedAt! > now ? `Saved. It goes live on ${stamp.format(state.publishedAt!)}` : "Saved. It is on the website now";
  });
}

export async function blogStats(): Promise<StatSet> {
  const live = notArchived();
  const [rows, month] = await Promise.all([
    prisma.blogPost.groupBy({ by: ["category", "published"], where: live, _count: true }),
    prisma.blogPost.count({ where: { ...live, published: true, publishedAt: { gte: startOfMonth(), lte: new Date() } } }),
  ]);
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((sum, r) => sum + r._count, 0);
  return {
    total: { label: "Total blogs", value: n(() => true), icon: "doc" },
    types: BLOG_CATEGORIES.map((c) => ({ label: c, value: n((r) => r.category === c), icon: "tag" })),
    ends: onOff(n((r) => r.published), n((r) => !r.published), "Published", "Draft"),
    more: [{ label: "Published this month", value: month, icon: "cal" }],
  };
}

/** For the numbers per filter. */
export const countBlog = (p: ListParams) => prisma.blogPost.count({ where: where(p) });
