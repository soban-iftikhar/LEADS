import "server-only";
import type { Metadata } from "next";
import { adminForm, adminResource } from "@/features/admin/registry";
import { ResourceForm } from "./ResourceForm";

export type FormParams = { params: Promise<{ id: string }> };

/** Tab title of an add or edit page. */
export async function formMetadata(resource: string, { params }: FormParams): Promise<Metadata> {
  const { config } = adminResource(resource);
  return { title: (await params).id === "new" ? (config.addLabel ?? `Add ${config.noun}`) : `Edit ${config.noun}` };
}

/** The add (<list>/new) or edit (<list>/<id>) page of an admin list. */
export async function AdminFormPage({ resource, params }: { resource: string } & FormParams) {
  const { id } = await params;
  const form = await adminForm(resource, id);
  return <ResourceForm key={id} {...form} />;
}
