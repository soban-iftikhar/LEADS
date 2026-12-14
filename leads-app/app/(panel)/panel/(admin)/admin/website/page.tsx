import type { Metadata } from "next";
import { WebsiteForm } from "@/features/admin/website/WebsiteForm";
import { can } from "@/lib/access/modules";
import { requireStaffPage } from "@/server/access";
import { websiteDetails } from "@/server/modules/admin/website";

export const metadata: Metadata = { title: "Contact details" };

export default async function WebsitePage() {
  const actor = await requireStaffPage("website:view", "/admin/website");
  return <WebsiteForm initial={await websiteDetails()} mayEdit={can(actor.grants, "website", "update")} />;
}
