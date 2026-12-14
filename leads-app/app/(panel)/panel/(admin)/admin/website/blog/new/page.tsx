import type { Metadata } from "next";
import { BlogForm } from "@/features/admin/blog/BlogForm";
import { dateAndTime } from "@/features/admin/blog/publish";
import { can } from "@/lib/access/modules";
import { requireStaffPage } from "@/server/access";

export const metadata: Metadata = { title: "Add Blog" };

export default async function AddBlogPage() {
  const { grants } = await requireStaffPage("website:create", "/admin/website/blog/new");
  const mayPublish = can(grants, "website", "publish");
  return (
    <BlogForm
      state="new"
      mayPublish={mayPublish}
      initial={{ category: "", title: "", slug: "", authorName: "", seoTitle: "", excerpt: "", focusKeywords: [], body: "", ctaTitle: "", ctaLink: "", ctaText: "", coverUrl: "", coverAlt: "", ...dateAndTime(new Date()), publishNow: mayPublish }}
    />
  );
}
