import "server-only";
import type { NextResponse } from "next/server";
import { ACCESS_TTL_SEC, type Audience } from "./tokens";

/**
 * The auth cookies, one pair per audience (DR-46). All are httpOnly and host-only (no Domain
 * attribute), so a buyer session on leads.pk never reaches app.leads.pk and the other way round.
 * Page scripts never see a token, and nothing is kept in localStorage or sessionStorage.
 *
 * - access: the JWT, sent on every request (Path=/). `__Host-` in production.
 * - refresh: the opaque token, sent only to that audience's auth routes. `__Secure-` in
 *   production, because `__Host-` cookies must use Path=/.
 */

const prod = process.env.NODE_ENV === "production";

const NAMES: Record<Audience, { access: string; refresh: string; refreshPath: string }> = {
  panel: { access: prod ? "__Host-leads_p" : "leads_p", refresh: prod ? "__Secure-leads_p_rt" : "leads_p_rt", refreshPath: "/api/auth" },
  buyer: { access: prod ? "__Host-leads_b" : "leads_b", refresh: prod ? "__Secure-leads_b_rt" : "leads_b_rt", refreshPath: "/api/buyer/auth" },
};

export const cookieNames = (aud: Audience) => NAMES[aud];

const base = { httpOnly: true, secure: prod, sameSite: "lax" as const };

export type IssuedTokens = { audience: Audience; accessToken: string; refreshToken: string | null; remember: boolean; refreshMaxAgeSec: number };

/** Sets the access cookie, and the refresh cookie when a new refresh token was issued. */
export function setAuthCookies(res: NextResponse, t: IssuedTokens): void {
  const n = NAMES[t.audience];
  res.cookies.set(n.access, t.accessToken, { ...base, path: "/", maxAge: ACCESS_TTL_SEC });
  if (t.refreshToken) {
    // without maxAge the cookie ends with the browser session; the session row expires on its own
    res.cookies.set(n.refresh, t.refreshToken, { ...base, path: n.refreshPath, ...(t.remember ? { maxAge: t.refreshMaxAgeSec } : {}) });
  }
}

export function clearAuthCookies(res: NextResponse, aud: Audience): void {
  const n = NAMES[aud];
  res.cookies.set(n.access, "", { ...base, path: "/", maxAge: 0 });
  res.cookies.set(n.refresh, "", { ...base, path: n.refreshPath, maxAge: 0 });
}
