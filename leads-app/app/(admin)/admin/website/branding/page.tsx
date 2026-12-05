import type { Metadata } from "next";
import { headers } from "next/headers";
import { BrandingForm } from "@/features/admin/website/BrandingForm";
import { allows } from "@/lib/admin/access";
import { siteContentFresh } from "@/server/modules/site/service";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Branding & contact" };

export default async function BrandingEditor() {
  const { grants } = await requireAdmin((await headers()).get("x-leads-path") ?? "/admin/website/branding");
  const { branding, contact } = await siteContentFresh();
  return <BrandingForm branding={branding} contact={contact} canEdit={allows(grants, "website:edit")} />;
}
