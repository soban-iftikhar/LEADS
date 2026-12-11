import type { Metadata, Viewport } from "next";
import { RootDocument } from "@/components/site/RootDocument";
import { siteOrigin } from "@/lib/sites";
import "../../globals.css";

// app.leads.pk: one panel for staff, owners, agents and agencies. Never indexed.
export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin("panel")),
  title: { default: "LEADS", template: "%s | LEADS" },
  description: "Your LEADS panel.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F4F1" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
};

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument site="panel">{children}</RootDocument>;
}
