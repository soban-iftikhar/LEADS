import { NextResponse, type NextRequest } from "next/server";
import { clearAuthCookies, cookieNames, setAuthCookies } from "@/server/auth/cookies";
import { refreshSession } from "@/server/auth/session";
import { clientIp } from "@/server/http/client-ip";
import { limit } from "@/server/http/rate-limit";
import { fail, noContent } from "@/server/http/response";
import { route, toErrorResponse } from "@/server/http/route";
import { safeNext } from "@/lib/redirects";
import { siteOrigin } from "@/lib/sites";

const LIMIT = { max: 60, windowSec: 300 };
const REFRESH_COOKIE = cookieNames("panel").refresh;

// Panel sessions only (DR-46); buyer sessions refresh at /api/buyer/auth/refresh.
// POST /api/auth/refresh -> 204 with a new access token (and a rotated refresh token); 401 when the
// session is over. The browser client calls it when an API call answers 401.
export const POST = route({
  auth: "public",
  limits: [{ key: "refresh", limit: LIMIT.max, windowSeconds: LIMIT.windowSec }],
  handler: async ({ request }) => {
    const r = await refreshSession(request.cookies.get(REFRESH_COOKIE)?.value, "panel");
    const res = r.ok ? noContent() : fail("Please log in.", 401);
    if (r.ok) setAuthCookies(res, r.tokens);
    else clearAuthCookies(res, "panel");
    return res;
  },
});

// GET /api/auth/refresh?next=/path -> back to `next` with fresh cookies, or to /login (/admin/login
// for admin pages).
// proxy.ts sends page navigations here when the access token is missing or about to expire.
export async function GET(request: NextRequest) {
  try {
    await limit(`refresh:ip:${clientIp(request)}`, LIMIT.max, LIMIT.windowSec);
  } catch (e) {
    return toErrorResponse(e);
  }
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  // same-origin redirects: `next` is a path (safeNext), the origin is this request's own
  const base = siteOrigin("panel");
  const r = await refreshSession(request.cookies.get(REFRESH_COOKIE)?.value, "panel");
  if (r.ok) {
    const res = NextResponse.redirect(new URL(next, base));
    setAuthCookies(res, r.tokens);
    return res;
  }
  // admins have their own sign-in page (password, then the authenticator code)
  const login = next === "/admin" || next.startsWith("/admin/") || next.startsWith("/admin?") ? "/admin/login" : "/login";
  const res = NextResponse.redirect(new URL(`${login}?next=${encodeURIComponent(next)}`, base));
  clearAuthCookies(res, "panel");
  return res;
}
