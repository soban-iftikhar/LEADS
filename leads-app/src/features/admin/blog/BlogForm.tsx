"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type InputHTMLAttributes } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { Box, FormField, FormHead, FormSection } from "@/features/admin/form-page/FormPage";
import { ImagePicker } from "@/features/admin/form-page/ImagePicker";
import { RichText } from "@/features/admin/form-page/RichText";
import { slugify } from "@/lib/slug";
import { saveArticleAction } from "./actions";
import { BLOG_CATEGORIES, KEYWORD_MAX, KEYWORDS_MAX, META_MAX, META_MIN, type BlogInput } from "./schema";

const LIST = "/admin/website/blog";
export type BlogDraft = Omit<BlogInput, "category"> & { category: BlogInput["category"] | "" };
type TextKey = { [K in keyof BlogDraft]-?: BlogDraft[K] extends string ? K : never }[keyof BlogDraft];

const PUBLISH_NOTE = {
  new: "Check to publish right away (past or today's date). Leave unchecked to schedule for a future date.",
  live: "This blog is on the website. Uncheck it and choose a future date to hide it until then.",
  scheduled: "This blog goes live at the date above. Check to publish right away.",
  draft: "This blog is a draft. Check to publish right away, or choose a future date to schedule it.",
};

/** Add and edit blog: one page, in the order a reader meets the parts. */
export function BlogForm({ initial, state, mayPublish }: { initial: BlogDraft; state: keyof typeof PUBLISH_NOTE; mayPublish: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [v, setV] = useState(initial);
  // the slug follows the title until someone types their own, or the blog already has one
  const [ownSlug, setOwnSlug] = useState(!!initial.id);
  const [keyword, setKeyword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const set = (change: Partial<BlogDraft>) => {
    setV((s) => ({ ...s, ...change }));
    setErrors((s) => ({ ...s, ...Object.fromEntries(Object.keys(change).map((k) => [k, ""])) }));
  };
  const addKeyword = () => {
    const words = keyword.split(",").map((w) => w.trim()).filter(Boolean);
    if (words.length) set({ focusKeywords: [...new Set([...v.focusKeywords, ...words])].slice(0, KEYWORDS_MAX) });
    setKeyword("");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    start(async () => {
      const r = await saveArticleAction(v);
      toast(r.ok ? r.message : r.error);
      if (r.ok) return router.push(LIST);
      setErrors(r.fieldErrors ?? {});
      requestAnimationFrame(() => document.querySelector(".fp .fmsg")?.scrollIntoView({ block: "center", behavior: "smooth" }));
    });
  };

  const textField = (key: TextKey, label: string, { wide, hint, onValue, ...input }: { wide?: boolean; hint?: string; onValue?: (x: string) => void } & InputHTMLAttributes<HTMLInputElement> = {}) => (
    <FormField label={label} required wide={wide} hint={hint} error={errors[key] || undefined}>
      {(p) => (
        <Box bad={!!errors[key]}>
          <input {...input} {...p} value={v[key]} onChange={(e) => (onValue ? onValue(e.target.value) : set({ [key]: e.target.value }))} />
        </Box>
      )}
    </FormField>
  );

  return (
    <>
      <FormHead title={initial.id ? "Edit Blog" : "Add Blog"} sub={initial.id ? "Change this blog post" : "Create a new blog post"} back={LIST} />
      <form className="card fp" noValidate onSubmit={submit}>
        <FormSection title="Basic Information">
          <FormField label="Category" required error={errors.category || undefined}>
            {(p) => (
              <Box bad={!!errors.category}>
                <select {...p} value={v.category} onChange={(e) => set({ category: BLOG_CATEGORIES.find((c) => c === e.target.value) ?? "" })}>
                  <option value="">Select category</option>
                  {BLOG_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Box>
            )}
          </FormField>
          {textField("title", "Title", { placeholder: "Enter blog title", onValue: (title) => set({ title, ...(ownSlug ? {} : { slug: slugify(title, "").slice(0, 70).replace(/-+$/, "") }) }) })}
          {textField("slug", "Slug", { placeholder: "blog-post-slug", hint: initial.id ? "Old links stop working when you change it" : undefined, onValue: (slug) => (setOwnSlug(true), set({ slug })) })}
          {textField("authorName", "Author Name", { placeholder: "Enter author name" })}
        </FormSection>

        <FormSection title="SEO">
          {textField("seoTitle", "SEO Title", { wide: true, placeholder: "Title shown in search results" })}
          <FormField label="Meta Description" required wide count={`${v.excerpt.trim().length}/${META_MAX}`} hint={`Short summary for search engines (${META_MIN}–${META_MAX} characters)`} error={errors.excerpt || undefined}>
            {(p) => <textarea {...p} className={cx("ta", errors.excerpt && "bad")} rows={3} maxLength={META_MAX} placeholder="Enter meta description" value={v.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />}
          </FormField>
          <FormField label="Focus Keywords" required wide error={errors.focusKeywords || undefined}>
            {(p) => (
              <>
                <div className="kw">
                  <Box bad={!!errors.focusKeywords}>
                    <input {...p} maxLength={KEYWORD_MAX} placeholder="Add a keyword and press Enter" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addKeyword())} />
                  </Box>
                  <Button icon="plus" onClick={addKeyword}>
                    Add
                  </Button>
                </div>
                {v.focusKeywords.length > 0 && (
                  <div className="kws">
                    {v.focusKeywords.map((k) => (
                      <span key={k}>
                        {k}
                        <button type="button" aria-label={`Remove ${k}`} onClick={() => set({ focusKeywords: v.focusKeywords.filter((x) => x !== k) })}>
                          <Icon name="x" size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </FormField>
        </FormSection>

        <FormSection title="Body">
          <FormField label="Blog Content" required wide error={errors.body || undefined}>
            {(p) => <RichText id={p.id} value={initial.body} invalid={p["aria-invalid"]} describedBy={p["aria-describedby"]} onChange={(body) => set({ body })} />}
          </FormField>
        </FormSection>

        <FormSection title="Call to Actions">
          {textField("ctaTitle", "CTA Title", { placeholder: "See houses for sale", hint: "The button under the blog" })}
          {textField("ctaLink", "CTA Link", { placeholder: "/islamabad", hint: "A page of our site, or a full https:// link" })}
          {textField("ctaText", "CTA Text", { wide: true, placeholder: "Looking for a house in Islamabad?", hint: "The line beside the button" })}
        </FormSection>

        <FormSection title="Images">
          <FormField label="Cover Image" required wide error={errors.coverUrl || undefined}>
            {(p) => <ImagePicker id={p.id} value={v.coverUrl} size="1200×750px" invalid={p["aria-invalid"]} onChange={(coverUrl) => set({ coverUrl })} />}
          </FormField>
          {textField("coverAlt", "Image Alt Text", { wide: true, placeholder: "Describe the image" })}
        </FormSection>

        <FormSection title="Publishing">
          {textField("publishDate", "Publish Date", { type: "date" })}
          {textField("publishTime", "Publish Time", { type: "time" })}
          <label className="fp-c wide">
            <input type="checkbox" className="cbx" checked={v.publishNow} disabled={!mayPublish} onChange={(e) => set({ publishNow: e.target.checked, publishDate: v.publishDate })} />
            <span>
              Publish immediately
              <small>{mayPublish ? PUBLISH_NOTE[state] : "You don't have the permission to publish. It is saved as it is now, for someone who has."}</small>
            </span>
          </label>
        </FormSection>

        <div className="fp-f">
          <Button href={LIST}>Cancel</Button>
          <Button variant="primary" type="submit" loading={pending}>
            Save Blog
          </Button>
        </div>
      </form>
    </>
  );
}
