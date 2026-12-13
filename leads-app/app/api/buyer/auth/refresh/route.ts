import { clearAuthCookies, cookieNames, setAuthCookies } from "@/server/auth/cookies";
import { refreshSession } from "@/server/auth/session";
import { fail, noContent } from "@/server/http/response";
import { route } from "@/server/http/route";

// POST /api/buyer/auth/refresh -> 204 with a new access token and a rotated refresh token; 401 when the
// session is over. The buyer twin of /api/auth/refresh (DR-46).
export const POST = route({
  auth: "public",
  audience: "buyer",
  limits: [{ key: "buyer-refresh", limit: 60, windowSeconds: 300 }],
  handler: async ({ request }) => {
    const r = await refreshSession(request.cookies.get(cookieNames("buyer").refresh)?.value, "buyer");
    const res = r.ok ? noContent() : fail("Verify your phone to continue.", 401);
    if (r.ok) setAuthCookies(res, r.tokens);
    else clearAuthCookies(res, "buyer");
    return res;
  },
});
