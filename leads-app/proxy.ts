import { NextResponse, type NextRequest } from "next/server";
import { siteForHost, siteUrl } from "@/lib/sites";
import { cookieNames } from "@/server/auth/cookies";
import { verifyAccessToken } from "@/server/auth/tokens";

/**
 * Host routing (DR-46) and the panel's page gate (Next.js proxy, Node runtime).
 *
 * 1. The Host header picks the site: leads.* → app/(buyer)/buyer, sell.* → app/(sell)/sell,
 *    app.* → app/(panel)/panel. The path is rewritten under that prefix, so a path that exists
 *    only on another site (leads.pk/dashboard) is simply not found. Unknown hosts get a 404.
 * 2. Guarded panel pages need a valid panel access JWT with time to spare; otherwise the visitor
 *    goes through /api/auth/refresh, which rotates the refresh token and comes back, or sends
 *    them to /login. Only the signature and expiry are checked here: the layouts and every API
 *    route still load the session row, so a revoked session is refused there.
 *
 * /api/* is shared and never rewritten: each handler checks the session audience itself.
 */
const REFRESH_AHEAD_SEC = 60;

/** Panel paths that need a signed-in user. /admin/login is where a signed-out admin lands. */
const GUARDED = /^\/(?:admin(?!\/login)|dashboard|leads|listings|packages|checkout|notifications|settings|visits|waiting|verify-phone|signup\/verify)(?:\/|$)/;

export function proxy(request: NextRequest) {
  const site = siteForHost(request.headers.get("host"));
  if (!site) return new NextResponse("Not found", { status: 404 });

  const { pathname, search } = request.nextUrl;
  const path = pathname + search;

  // the seller area pages used to live at /sell/<city>/<area> on the main domain
  if (site === "sell" && pathname.startsWith("/sell/")) {
    return NextResponse.redirect(siteUrl("sell", pathname.slice("/sell".length) + search), 301);
  }

  if (site === "panel" && GUARDED.test(pathname)) {
    const claims = verifyAccessToken(request.cookies.get(cookieNames("panel").access)?.value, "panel");
    if (!claims || claims.exp - Date.now() / 1000 < REFRESH_AHEAD_SEC) {
      // redirects are built from the configured origin, never from the request's own URL
      return NextResponse.redirect(siteUrl("panel", `/api/auth/refresh?next=${encodeURIComponent(path)}`));
    }
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${site}${pathname === "/" ? "" : pathname}`;
  const headers = new Headers(request.headers);
  headers.set("x-leads-path", path);
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  // everything except the API, Next's own files and static assets (robots.txt and sitemap.xml are
  // served per site, so they do go through)
  matcher: ["/((?!api/|_next/|.*\\.(?:svg|png|jpe?g|gif|webp|avif|ico|css|js|map|woff2?|ttf|webmanifest|mp4|webm|pdf)$).*)"],
};
