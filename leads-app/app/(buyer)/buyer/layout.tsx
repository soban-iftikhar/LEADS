import type { Metadata } from "next";
import { RootDocument } from "@/components/site/RootDocument";
import { siteOrigin } from "@/lib/sites";
import "../../globals.css";

// leads.pk: the buyer catalog. Its pages, header and footer arrive with the buyer site build.
export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin("buyer")),
  title: { default: "LEADS", template: "%s | LEADS" },
};

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument site="buyer">{children}</RootDocument>;
}
