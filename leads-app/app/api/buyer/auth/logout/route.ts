import { clearAuthCookies, cookieNames } from "@/server/auth/cookies";
import { sessionIdForRefreshToken } from "@/server/auth/session";
import { noContent } from "@/server/http/response";
import { route } from "@/server/http/route";
import { logout } from "@/server/modules/auth/service";

// POST /api/buyer/auth/logout -> 204, session revoked and both buyer cookies cleared (DR-46).
export const POST = route({
  auth: "public",
  audience: "buyer",
  handler: async ({ request, auth }) => {
    const refresh = request.cookies.get(cookieNames("buyer").refresh)?.value;
    const sessionId = auth?.session.id ?? (refresh ? (await sessionIdForRefreshToken(refresh))?.id : undefined);
    if (sessionId) await logout(sessionId);
    const res = noContent();
    clearAuthCookies(res, "buyer");
    return res;
  },
});
