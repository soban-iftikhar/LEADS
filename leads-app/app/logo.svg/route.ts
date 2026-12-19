import { markSvg } from "@/lib/brand-theme";
import { siteTheme } from "@/server/modules/site/theme";

export const dynamic = "force-dynamic";

// GET /logo.svg on every site: the LEADS mark in the colours of the theme (tab icon, structured data).
// Pages ask for it with the colours in the address, so a new theme is a new address.
export async function GET() {
  return new Response(markSvg(await siteTheme()), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
}
