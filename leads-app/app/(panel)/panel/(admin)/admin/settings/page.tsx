import type { Metadata } from "next";
import { GeneralForm } from "@/features/admin/general/components/GeneralForm";
import { getGeneralSettings } from "@/features/admin/general/queries";

export const metadata: Metadata = { title: "General" };

export default async function GeneralSettingsPage() {
  return <GeneralForm initial={await getGeneralSettings()} />;
}
