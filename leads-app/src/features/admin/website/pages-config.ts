import type { ResourceConfig } from "@/lib/admin/resource";

export const pagesConfig: ResourceConfig = {
  resource: "pages",
  title: "Pages",
  sub: "About, terms, privacy and any other page of the website",
  noun: "page",
  columns: [
    { key: "title", label: "Page", type: "title", sort: "title" },
    { key: "status", label: "Status", type: "pill" },
    { key: "footer", label: "In footer", type: "text" },
    { key: "updated", label: "Updated", type: "text", sort: "updated" },
  ],
  tabs: [
    { value: "all", label: "All" },
    { value: "published", label: "Published" },
    { value: "draft", label: "Draft" },
  ],
  fields: [
    { key: "title", label: "Title", kind: "text", required: true },
    { key: "slug", label: "Web address", kind: "text", required: true, hint: "leads.pk/<this>. Small letters, numbers and dashes, e.g. terms" },
    { key: "body", label: "Content", kind: "textarea", hint: "Markdown: # Heading, ## Subheading, **bold**, *italic*, - list, [link](https://...)" },
    { key: "status", label: "Status", kind: "select", options: [{ value: "draft", label: "Draft (hidden)" }, { value: "published", label: "Published" }] },
    { key: "footer", label: "Show in footer", kind: "select", options: [{ value: "no", label: "No" }, { value: "yes", label: "Yes" }] },
    { key: "seoTitle", label: "Search title", kind: "text", hint: "Optional. Up to 70 characters; the page title is used if empty." },
    { key: "seoDescription", label: "Search description", kind: "textarea", hint: "Optional. Up to 170 characters, shown under the title in Google." },
  ],
  addLabel: "Add page",
  canEdit: true,
  canArchive: true,
};
