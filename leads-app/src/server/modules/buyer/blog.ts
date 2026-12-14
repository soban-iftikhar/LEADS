import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { articleHtml, readMinutes } from "@/features/buyer/article";
import { cleanHtml, htmlText } from "@/lib/rich-text";
import type { BlogArticle, BlogCard } from "@/features/buyer/types";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";

/** Published articles for the buyer site (DR-50). Drafts, scheduled and deleted posts never leave the panel. */

const live = () => ({ published: true, publishedAt: { lte: new Date() }, ...notArchived() }) satisfies Prisma.BlogPostWhereInput;
const NEWEST: Prisma.BlogPostOrderByWithRelationInput[] = [{ publishedAt: "desc" }, { id: "asc" }];
export const BLOG_PAGE = 9;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

type Post = Prisma.BlogPostGetPayload<object>;
const cardOf = (p: Post): BlogCard => ({
  slug: p.slug,
  href: `/blog/${p.slug}`,
  title: p.title,
  excerpt: p.excerpt,
  category: p.category,
  author: p.authorName,
  cover: p.coverUrl,
  coverAlt: p.coverAlt ?? "",
  date: day.format(p.publishedAt ?? p.createdAt),
  minutes: readMinutes(htmlText(articleHtml(p.body))),
});

export async function latestPosts(take: number, not?: string): Promise<BlogCard[]> {
  return (await prisma.blogPost.findMany({ where: { ...live(), ...(not ? { slug: { not } } : {}) }, orderBy: NEWEST, take })).map(cardOf);
}

export async function blogPage(wanted: number): Promise<{ posts: BlogCard[]; page: number; pages: number }> {
  const pages = Math.max(1, Math.ceil((await prisma.blogPost.count({ where: live() })) / BLOG_PAGE));
  const page = Math.min(Math.max(1, wanted), pages);
  const rows = await prisma.blogPost.findMany({ where: live(), orderBy: NEWEST, skip: (page - 1) * BLOG_PAGE, take: BLOG_PAGE });
  return { posts: rows.map(cardOf), page, pages };
}

export const postBySlug = cache(async (slug: string): Promise<BlogArticle | null> => {
  const p = await prisma.blogPost.findFirst({ where: { ...live(), slug } });
  return p && { ...cardOf(p), body: cleanHtml(articleHtml(p.body)), seoTitle: p.seoTitle ?? p.title, keywords: p.focusKeywords, cta: p.ctaTitle && p.ctaLink && p.ctaText ? { title: p.ctaTitle, href: p.ctaLink, text: p.ctaText } : null, publishedAt: (p.publishedAt ?? p.createdAt).toISOString(), updatedAt: p.updatedAt.toISOString() };
});

export const livePostSlugs = () => prisma.blogPost.findMany({ where: live(), select: { slug: true, updatedAt: true }, orderBy: NEWEST, take: 1000 });
