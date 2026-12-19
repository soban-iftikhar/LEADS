import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WebsiteForm } from "@/features/admin/website/WebsiteForm";
import { can } from "@/lib/access/modules";
import { firstValues } from "@/lib/admin/resource";
import type { SitePage } from "@/lib/site-content/fields";
import { pagesOf, SITE, SITE_NAME, siteOfSlug } from "@/lib/site-content/pages";
import { requireStaffPage } from "@/server/access";
import { websiteValues } from "@/server/modules/admin/website";

type Props = { params: Promise<{ site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = siteOfSlug((await params).site);
  return { title: site ? SITE_NAME[site] : "Website" };
}

/** /admin/website/buyer and /admin/website/seller: the texts of one site, never both. */
export default async function WebsitePage({ params, searchParams }: Props) {
  const { site: slug } = await params;
  const site = siteOfSlug(slug);
  if (!site) notFound();
  const actor = await requireStaffPage("website:view", `/admin/website/${slug}`);
  const want = firstValues(await searchParams);
  const pages = pagesOf(site);
  const page = pages.find((k) => k === want.page) ?? pages[0]!;
  const sections = Object.keys((SITE[page] as SitePage).sections);
  return <WebsiteForm key={site} site={site} initial={await websiteValues(site)} start={{ page, section: sections.find((s) => s === want.section) ?? sections[0]! }} mayEdit={can(actor.grants, "website", "update")} />;
}
