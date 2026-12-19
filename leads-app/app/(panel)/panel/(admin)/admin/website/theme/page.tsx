import type { Metadata } from "next";
import { ThemeForm } from "@/features/admin/theme/ThemeForm";
import { can } from "@/lib/access/modules";
import { requireStaffPage } from "@/server/access";
import { setting } from "@/server/modules/settings/service";

export const metadata: Metadata = { title: "Theme" };

export default async function ThemePage() {
  const actor = await requireStaffPage("website:view", "/admin/website/theme");
  return <ThemeForm initial={await setting("site.theme")} mayEdit={can(actor.grants, "website", "update")} />;
}
