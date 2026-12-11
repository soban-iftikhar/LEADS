import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { cookieNames } from "./cookies";
import { authFromAccessToken, type Auth } from "./session";
import type { Audience } from "./tokens";

/** Signed-in session of `aud` for a route handler, or null. Reads only that audience's cookie. */
export function authFromRequest(request: NextRequest, aud: Audience): Promise<Auth | null> {
  return authFromAccessToken(request.cookies.get(cookieNames(aud).access)?.value, aud);
}

const authFor = cache(async (aud: Audience): Promise<Auth | null> => {
  const token = (await cookies()).get(cookieNames(aud).access)?.value;
  return authFromAccessToken(token, aud);
});

/** Signed-in panel session for server components (memoised for one render), or null. */
export const currentAuth = (): Promise<Auth | null> => authFor("panel");

/** Signed-in buyer session for buyer-site server components, or null. */
export const currentBuyerAuth = (): Promise<Auth | null> => authFor("buyer");
