import type { Metadata } from "next";
import { LegalPage } from "@/features/buyer/components/LegalPage";
import { PRIVACY } from "@/features/buyer/legal";

export const metadata: Metadata = { title: PRIVACY.title, description: PRIVACY.intro, alternates: { canonical: "/privacy" } };

export default function Page() {
  return <LegalPage doc={PRIVACY} />;
}
