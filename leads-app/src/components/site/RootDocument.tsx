import { Geist, Geist_Mono } from "next/font/google";
import { SelectMenus } from "@/components/site/SelectMenus";
import { Telemetry } from "@/components/telemetry/Telemetry";
import { themeScript } from "@/lib/theme";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

/**
 * The <html> and <body> every site's root layout renders (DR-46: one app, three sites, each
 * with its own root layout). `className` adds a site's own font variables; `site` lands on
 * <body data-site> so a site can scope its tokens.
 */
export function RootDocument({ children, site, className = "" }: { children: React.ReactNode; site: "buyer" | "sell" | "panel"; className?: string }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${geistMono.variable} ${className}`.trim()} suppressHydrationWarning>
      <head>
        {/* Sets data-theme before paint so there is no flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body data-site={site}>
        {children}
        <SelectMenus />
        <Telemetry />
      </body>
    </html>
  );
}
