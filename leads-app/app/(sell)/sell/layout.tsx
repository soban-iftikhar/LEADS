import type { Metadata, Viewport } from "next";
import { Ghar } from "@/components/brand/Ghar";
import { RootDocument } from "@/components/site/RootDocument";
import { siteOrigin } from "@/lib/sites";
import { activeRegions } from "@/server/modules/catalog/service";
import "../../globals.css";

// sell.leads.pk: seller promo, pricing and area pages; sign-up and log-in go to the panel
export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin("sell")),
  title: { default: "LEADS", template: "%s | LEADS" },
  description: "Buyers for your property in Islamabad and Rawalpindi.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F4F1" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
};

export default async function SellLayout({ children }: { children: React.ReactNode }) {
  const cities = await activeRegions().then((r) => r.map((c) => c.name)).catch(() => []);
  return (
    <RootDocument site="sell">
      <div className="mkt" id="mkt-root" style={{ minHeight: "100%" }}>
        {children}
        <Ghar area="marketing" cities={cities} />
      </div>
    </RootDocument>
  );
}
