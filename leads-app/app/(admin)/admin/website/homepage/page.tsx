import type { Metadata } from "next";
import { headers } from "next/headers";
import { HomepageForm } from "@/features/admin/website/HomepageForm";
import { allows } from "@/lib/admin/access";
import { siteContentFresh } from "@/server/modules/site/service";
import { requireAdmin } from "@/server/pages";

export const metadata: Metadata = { title: "Homepage" };

export default async function HomepageEditor() {
  const { grants } = await requireAdmin((await headers()).get("x-leads-path") ?? "/admin/website/homepage");
  const { homepage } = await siteContentFresh();
  return <HomepageForm initial={homepage} canEdit={allows(grants, "website:edit")} />;
}
