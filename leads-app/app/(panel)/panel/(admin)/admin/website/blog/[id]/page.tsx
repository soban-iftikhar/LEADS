import type { Metadata } from "next";
import { BlogForm } from "@/features/admin/blog/BlogForm";
import { can } from "@/lib/access/modules";
import { requireStaffPage } from "@/server/access";
import { blogForm } from "@/server/modules/admin/blog";
import { orNotFound, pageId } from "@/server/pages";

export const metadata: Metadata = { title: "Edit Blog" };

export default async function EditBlogPage({ params }: { params: Promise<{ id: string }> }) {
  const id = pageId((await params).id);
  const { grants } = await requireStaffPage("website:update", `/admin/website/blog/${id}`);
  const { values, state } = await orNotFound(blogForm(id));
  return <BlogForm key={id} initial={values} state={state} mayPublish={can(grants, "website", "publish")} />;
}
