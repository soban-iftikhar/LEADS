import "server-only";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "@/server/env";

/**
 * Access tokens (DR-45): a signed JWT (HS256) that lives 15 minutes in an httpOnly cookie.
 * It names the session (`sid`), so every request can still be checked against `app.sessions`
 * and logout, suspension or a password change take effect at once. The long-lived credential is
 * the opaque refresh token, stored only as a SHA-256 hash (see session.ts).
 */

export const ACCESS_TTL_SEC = 15 * 60;
const ISSUER = "leads";

/**
 * Who a token is for (DR-46): "panel" (app.leads.pk: staff, owners, agents, agencies) or "buyer"
 * (leads.pk). It is the JWT `aud`; a token is only ever accepted by its own audience.
 */
export const AUDIENCES = ["panel", "buyer"] as const;
export type Audience = (typeof AUDIENCES)[number];

export type AccessClaims = { sub: string; sid: string; aud: Audience; role: Role };

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign({ sid: claims.sid, role: claims.role }, env().JWT_SECRET, {
    algorithm: "HS256",
    subject: claims.sub,
    issuer: ISSUER,
    audience: claims.aud,
    expiresIn: ACCESS_TTL_SEC,
  });
}

export type VerifiedAccess = AccessClaims & { exp: number };

/** The claims of a valid, unexpired access token for `aud`, or null. Only HS256 is accepted. */
export function verifyAccessToken(token: string | undefined | null, aud: Audience): VerifiedAccess | null {
  if (!token || token.length > 2048) return null;
  try {
    const p = jwt.verify(token, env().JWT_SECRET, { algorithms: ["HS256"], issuer: ISSUER, audience: aud });
    if (typeof p === "string" || typeof p.sub !== "string" || typeof p.sid !== "string" || typeof p.role !== "string" || typeof p.exp !== "number") return null;
    return { sub: p.sub, sid: p.sid, aud, role: p.role as Role, exp: p.exp };
  } catch {
    return null;
  }
}

/** Opaque refresh token: 32 random bytes in the cookie, only its SHA-256 in the database. */
export function newRefreshToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
