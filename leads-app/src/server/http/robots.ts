import "server-only";
import { siteUrl, type Site } from "@/lib/sites";

/**
 * robots.txt per site. Next only supports one app-level robots.ts, and each host needs its
 * own, so every site serves /robots.txt from a route handler that calls this.
 */
const RULES: Record<Site, string[]> = {
  buyer: ["Allow: /", "Disallow: /api/", "Disallow: /saved"],
  sell: ["Allow: /", "Disallow: /api/"],
  // the panel is private: nothing in it should be indexed
  panel: ["Disallow: /"],
};

export function robotsResponse(site: Site): Response {
  const lines = ["User-agent: *", ...RULES[site]];
  if (site !== "panel") lines.push("", `Sitemap: ${siteUrl(site, "/sitemap.xml")}`);
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
