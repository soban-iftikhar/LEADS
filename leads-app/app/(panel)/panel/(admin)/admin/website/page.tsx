import { redirect } from "next/navigation";
import { requireStaffPage } from "@/server/access";

/** Each site has a screen of its own; the buyer site comes first. */
export default async function WebsiteIndex() {
  await requireStaffPage("website:view", "/admin/website");
  redirect("/admin/website/buyer");
}
