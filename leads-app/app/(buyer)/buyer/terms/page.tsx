import type { Metadata } from "next";
import { LegalPage } from "@/features/buyer/components/LegalPage";
import { TERMS } from "@/features/buyer/legal";

export const metadata: Metadata = { title: TERMS.title, description: TERMS.intro, alternates: { canonical: "/terms" } };

export default function Page() {
  return <LegalPage doc={TERMS} />;
}
