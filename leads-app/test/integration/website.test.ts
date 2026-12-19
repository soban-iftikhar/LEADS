import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlogInput } from "@/features/admin/blog/schema";
import { dateAndTime } from "@/features/admin/blog/publish";
import { ALL_GRANTS, type Grants } from "@/lib/access/modules";
import { DEFAULT_THEME } from "@/lib/brand-theme";
import { SITE } from "@/lib/site-content/pages";
import { prisma } from "@/server/db";
import { blogForm, saveArticle } from "@/server/modules/admin/blog";
import { saveTheme, saveWebsite, websiteValues } from "@/server/modules/admin/website";
import { postBySlug } from "@/server/modules/buyer/blog";
import { setting } from "@/server/modules/settings/service";
import { officeDetails, siteContent } from "@/server/modules/site/content";
import { insertUser, resetIdentity } from "./db";

vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));

const actor = async (grants: Grants = ALL_GRANTS) => ({ id: await insertUser({ kind: "STAFF" }), name: "Admin", grants });

beforeEach(async () => {
  await resetIdentity();
  await prisma.appSetting.deleteMany({ where: { key: { in: ["site.content", "site.contact", "site.social", "site.theme"] } } });
  await prisma.blogPost.deleteMany();
});
afterAll(() => prisma.$disconnect());

describe("website settings", () => {
  const originals = (fields: Record<string, { value: unknown }>) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value]));

  it("shows the original text until it is changed, and stores only the change", async () => {
    const me = await actor();
    const { hero } = SITE.home.sections;
    expect((await siteContent("home")).hero.title).toBe(hero.fields.title.value);
    await saveWebsite(me, [{ page: "home", section: "hero", values: { ...originals(hero.fields), title: "Buy in" } }]);
    expect((await siteContent("home")).hero).toMatchObject({ title: "Buy in", text: hero.fields.text.value });
    expect(await setting("site.content")).toEqual({ home: { hero: { title: "Buy in" } } });
    await saveWebsite(me, [{ page: "home", section: "hero", values: originals(hero.fields) }]);
    expect(await setting("site.content")).toEqual({ home: {} });
  });

  it("keeps the office and social links in their own settings", async () => {
    const values = { ...originals(SITE.home.sections.header.fields), officeName: "LEADS HQ", office: "Blue Area", city: "Islamabad", days: "Mon to Sat", hours: "10 to 7", social: [{ name: "X", href: "https://x.com/leads" }] };
    await saveWebsite(await actor(), [{ page: "home", section: "header", values }]);
    expect(await officeDetails()).toMatchObject({ office: "LEADS HQ, Blue Area, Islamabad", hours: "Mon to Sat, 10 to 7" });
    expect((await siteContent("home")).header).toMatchObject({ officeName: "LEADS HQ", social: values.social, blog: "Blog" });
    expect(await setting("site.content")).toEqual({ home: {} });
  });

  it("refuses a bad value and says where", async () => {
    const values = { ...originals(SITE.home.sections.hero.fields), title: "" };
    await expect(saveWebsite(await actor(), [{ page: "home", section: "hero", values }])).rejects.toMatchObject({ errors: { "home.hero.title": "Title is needed" } });
    await expect(saveWebsite(await actor(), [{ page: "home", section: "constructor", values }])).rejects.toMatchObject({ status: 404 });
  });
});

describe("sites and theme", () => {
  it("loads one site at a time", async () => {
    expect(Object.keys(await websiteValues("sell"))).toEqual(["sell"]);
    expect(Object.keys(await websiteValues("buyer"))).not.toContain("sell");
  });

  it("saves the two colours, logs them, and falls back when the stored pair would break a page", async () => {
    const theme = { primary: "#2563EB", secondary: "#0F172A" };
    await saveTheme(await actor(), theme);
    expect(await setting("site.theme")).toEqual(theme);
    expect((await prisma.auditLog.findFirstOrThrow({ orderBy: { createdAt: "desc" } })).summary).toBe("Website theme: original colours → #2563EB and #0F172A");
    await prisma.appSetting.update({ where: { key: "site.theme" }, data: { value: { primary: "#FFFFFF", secondary: "#FFFFFF" } } });
    expect(await setting("site.theme")).toEqual(DEFAULT_THEME);
  });
});

describe("blog", () => {
  const later = new Date(Date.now() + 86_400_000);
  const input = (change: Partial<BlogInput> = {}): BlogInput => ({
    category: "Market", title: "Prices in G-13 this month", slug: "prices-in-g-13", authorName: "LEADS team", seoTitle: "G-13 prices", excerpt: "What houses in G-13 cost this month and how that compares.", focusKeywords: ["G-13", "G-13", "prices"],
    body: "<p>Prices went up.</p><script>alert(1)</script>", ctaTitle: "See houses", ctaLink: "/islamabad", ctaText: "Looking in G-13?", coverUrl: "/uploads/site/a.jpg", coverAlt: "A house", ...dateAndTime(new Date()), publishNow: true, ...change,
  });
  const saved = () => prisma.blogPost.findFirstOrThrow();

  it("publishes a clean article with its SEO and button", async () => {
    await saveArticle(await actor(), input());
    expect(await postBySlug("prices-in-g-13")).toMatchObject({ body: "<p>Prices went up.</p>", seoTitle: "G-13 prices", keywords: ["G-13", "prices"], cta: { title: "See houses", href: "/islamabad" } });
    await expect(saveArticle(await actor(), input())).rejects.toMatchObject({ errors: { slug: expect.any(String) } });
  });

  it("hides a scheduled article until its time", async () => {
    expect(await saveArticle(await actor(), input({ publishNow: false, ...dateAndTime(later) }))).toContain("goes live on");
    expect(await postBySlug("prices-in-g-13")).toBeNull();
    const { id } = await saved();
    expect(await blogForm(id)).toMatchObject({ state: "scheduled", values: { publishNow: false, ...dateAndTime(later) } });
    await prisma.blogPost.update({ where: { id }, data: { publishedAt: new Date(Date.now() - 1000) } });
    expect(await postBySlug("prices-in-g-13")).not.toBeNull();
  });

  it("stays a draft for someone who may not publish", async () => {
    await saveArticle(await actor({ blog: ["view", "create"] }), input());
    expect((await saved()).published).toBe(false);
  });
});
