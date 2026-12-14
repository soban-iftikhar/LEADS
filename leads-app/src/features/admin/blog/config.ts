import type { ResourceConfig } from "@/lib/admin/resource";
import { BLOG_CATEGORIES } from "./schema";

const CATEGORIES = BLOG_CATEGORIES.map((c) => ({ value: c, label: c }));

export const blogConfig: ResourceConfig = {
  resource: "blog",
  title: "Blog",
  sub: "Guides and news on the buyer site",
  noun: "blog",
  columns: [
    { key: "id", label: "Blog ID", type: "text", fixed: true },
    { key: "title", label: "Title", type: "long", sort: "title", fixed: true },
    { key: "category", label: "Category", type: "text", sort: "category" },
    { key: "author", label: "Author", type: "text", sort: "author" },
    { key: "published", label: "Published on", type: "text", sort: "published" },
    { key: "slug", label: "Slug", type: "text", off: true },
    { key: "keywords", label: "Focus keywords", type: "long", off: true },
    { key: "status", label: "Status", type: "status", fixed: true },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "published", label: "Published" },
    { value: "scheduled", label: "Scheduled" },
    { value: "draft", label: "Drafts" },
  ],
  filters: [{ key: "category", label: "Category", kind: "select", options: CATEGORIES }],
  addLabel: "Add Blog",
  formHref: "/admin/website/blog",
  perms: { create: "website:create", update: "website:update", delete: "website:delete", toggle: "website:publish" },
  restorable: true,
  toggle: { on: "Published", off: "Draft" },
  emptyHint: "Blogs you add are listed here.",
};
