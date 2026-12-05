import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Markdown, parseBlocks } from "./Markdown";
import { DEFAULT_HOMEPAGE, faqsFor, homepageSchema, pageSchema } from "@/lib/site/content";

const html = (src: string) => renderToStaticMarkup(createElement(Markdown, { source: src }));

describe("page markdown", () => {
  it("renders the subset", () => {
    expect(parseBlocks("# T\n\nA\nB\n\n- x\n- y\n\n1. z").map((b) => b.kind)).toEqual(["h1", "p", "ul", "ol"]);
    expect(html("**b** and *i* [w](https://x.pk)")).toBe('<p><strong>b</strong> and <em>i</em> <a href="https://x.pk" rel="noopener noreferrer nofollow" target="_blank">w</a></p>');
  });

  it("never emits markup or unsafe links from page content", () => {
    const out = html('<script>alert(1)</script>\n\n[x](javascript:alert(1)) [y](//evil.com)\n\n<img src=x onerror=alert(1)>');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain('href="//evil');
  });
});

describe("site content", () => {
  it("defaults pass their own schema", () => {
    expect(homepageSchema.safeParse(DEFAULT_HOMEPAGE).success).toBe(true);
  });

  it("a saved homepage with only some sections switched keeps the others on", () => {
    const r = homepageSchema.safeParse({ ...DEFAULT_HOMEPAGE, sections: { agencies: false } });
    expect(r.success && r.data.sections).toMatchObject({ agencies: false, pricing: true, faq: true });
  });

  it("fills {cities} in FAQ answers", () => {
    expect(faqsFor(DEFAULT_HOMEPAGE, ["Islamabad", "Rawalpindi"]).at(-1)?.a).toBe("Islamabad and Rawalpindi for now.");
  });

  it("page addresses can't take a route the site uses", () => {
    const base = { title: "T", body: "", status: "draft", footer: "no", seoTitle: "", seoDescription: "" } as const;
    expect(pageSchema.safeParse({ ...base, slug: "admin" }).success).toBe(false);
    expect(pageSchema.safeParse({ ...base, slug: "Terms Of Use" }).success).toBe(false);
    expect(pageSchema.safeParse({ ...base, slug: "terms-of-use" }).success).toBe(true);
  });
});
