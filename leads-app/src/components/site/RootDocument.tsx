import { Geist, Geist_Mono } from "next/font/google";
import { SelectMenus } from "@/components/site/SelectMenus";
import { Telemetry } from "@/components/telemetry/Telemetry";
import { themeCss } from "@/lib/brand-theme";
import { themeScript } from "@/lib/theme";
import { siteTheme } from "@/server/modules/site/theme";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

/**
 * The <html> and <body> every site's root layout renders (DR-46: one app, three sites, each
 * with its own root layout). `className` adds a site's own font variables; `site` lands on
 * <body data-site> so a site can scope its tokens. The colours an admin chose (Website > Theme)
 * come as one <style> that sets the same tokens, so every component follows.
 */
export async function RootDocument({ children, site, className = "" }: { children: React.ReactNode; site: "buyer" | "sell" | "panel"; className?: string }) {
  const theme = await siteTheme();
  const css = themeCss(theme);
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${geistMono.variable} ${className}`.trim()} suppressHydrationWarning>
      <head>
        {/* Sets data-theme before paint so there is no flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
        <link rel="icon" type="image/svg+xml" href={`/logo.svg?v=${(theme.primary + theme.secondary).replaceAll("#", "")}`} />
      </head>
      <body data-site={site}>
        {children}
        <SelectMenus />
        <Telemetry />
      </body>
    </html>
  );
}
