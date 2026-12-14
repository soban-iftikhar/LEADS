import type { Metadata } from "next";
import { WebsiteForm } from "@/features/admin/website/WebsiteForm";
import { can } from "@/lib/access/modules";
import { firstValues } from "@/lib/admin/resource";
import type { SitePage } from "@/lib/site-content/fields";
import { SITE, SITE_KEYS } from "@/lib/site-content/pages";
import { requireStaffPage } from "@/server/access";
import { websiteValues } from "@/server/modules/admin/website";

export const metadata: Metadata = { title: "Website Settings" };

export default async function WebsitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireStaffPage("website:view", "/admin/website");
  const want = firstValues(await searchParams);
  const page = SITE_KEYS.find((k) => k === want.page) ?? SITE_KEYS[0];
  const sections = Object.keys((SITE[page] as SitePage).sections);
  return <WebsiteForm initial={await websiteValues()} start={{ page, section: sections.find((s) => s === want.section) ?? sections[0]! }} mayEdit={can(actor.grants, "website", "update")} />;
}
