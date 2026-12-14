import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import { Suspense } from "react";
import { RootDocument } from "@/components/site/RootDocument";
import { BuyerProvider } from "@/features/buyer/components/BuyerProvider";
import { Footer } from "@/features/buyer/components/Footer";
import { Header, TopBar } from "@/features/buyer/components/Header";
import { siteOrigin } from "@/lib/sites";
import { footerData, navData } from "@/server/modules/buyer/catalog";
import { siteContent } from "@/server/modules/site/content";
import "../../globals.css";
import "@/styles/buyer.css";

const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-poppins", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin("buyer")),
  title: { default: "Property for sale in Islamabad and Rawalpindi", template: "%s | LEADS" },
  description: "Houses, flats, plots and shops for sale in Islamabad and Rawalpindi. Compare prices and contact sellers directly. Free for buyers.",
};

/** leads.pk, the buyer site (DESIGN_GUIDE 3): top bar, header with nested menus, footer, buyer tokens. */
export default async function BuyerLayout({ children }: { children: React.ReactNode }) {
  const [nav, foot, { header, footer, chat }] = await Promise.all([navData(), footerData(), siteContent("home")]);
  return (
    <RootDocument site="buyer" className={poppins.variable}>
      <BuyerProvider>
        <Suspense fallback={<div className="b-top" style={{ height: 40 }} />}>
          <TopBar cities={nav.cities} contact={foot.contact} social={foot.social} message={chat.message} />
        </Suspense>
        <Suspense fallback={<div className="b-head" style={{ height: 73 }} />}>
          <Header nav={nav} text={header} />
        </Suspense>
        <main id="main">{children}</main>
        <Footer data={foot} nav={nav} text={footer} message={chat.message} />
      </BuyerProvider>
    </RootDocument>
  );
}
