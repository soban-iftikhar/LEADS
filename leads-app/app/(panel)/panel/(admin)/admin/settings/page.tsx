import { requireStaffPage } from "@/server/access";
import type { Metadata } from "next";
import { GeneralForm } from "@/features/admin/general/components/GeneralForm";
import { getGeneralSettings } from "@/features/admin/general/queries";

export const metadata: Metadata = { title: "General" };

export default async function GeneralSettingsPage() {
  await requireStaffPage("settings:view", "/admin/settings");
  return <GeneralForm initial={await getGeneralSettings()} />;
}
