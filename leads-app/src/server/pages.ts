import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { needsSecondStep } from "@/server/access";
import { currentAuth } from "@/server/auth/current";
import type { Auth } from "@/server/auth/session";
import { AppError } from "@/server/http/errors";
import type { Permission } from "@/lib/access/modules";
import { needsPhoneFor } from "@/lib/access/modules";
import { mayDo } from "@/lib/customer-nav";
import { isUuid } from "@/lib/ids";
import { getMe, isCustomerUser, ownerOf } from "@/server/modules/account/service";
import type { Owner } from "@/server/modules/listings/service";
import type { Me } from "@/types/api";

/**
 * Helpers for server components (pages and layouts). Pages read data by calling the services
 * directly with the signed-in customer's id; no HTTP round trip to our own API.
 */

export type Viewer = { auth: Auth; me: Me; owner: Owner };

const isCustomer = (auth: Auth) => !!auth.user.customer && isCustomerUser(auth.user);

/** The signed-in customer, or null (signed out, or an account that isn't a customer). */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const auth = await currentAuth();
  if (!auth || !isCustomer(auth)) return null;
  return { auth, me: await getMe(auth.user.id), owner: ownerOf(auth.user) };
});

/** Guest-only pages: a signed-in customer goes on to the app (or to confirm their email first). */
export async function requireGuest(): Promise<void> {
  const v = await getViewer();
  if (v) redirect(v.me.user.emailVerified ? "/dashboard" : "/signup/verify");
}

/**
 * Customer pages, in order: signed out -> /login; email not confirmed -> /signup/verify;
 * `permission` switched off -> the panel home, which picks a screen they may open, or the waiting
 * page for accounts not approved yet (DR-48); a page that changes something (listings:create…)
 * without a verified WhatsApp number -> /verify-phone (DR-56). Looking around needs no number.
 */
export async function requireCustomer(path = "/dashboard", permission?: Permission): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!v.me.user.emailVerified) redirect(`/signup/verify?next=${encodeURIComponent(path)}`);
  if (permission && !mayDo(v.me.grants, permission)) redirect("/");
  if (permission && needsPhoneFor(v.owner.kind, v.me.user.phoneVerified, permission)) redirect(`/verify-phone?next=${encodeURIComponent(path)}`);
  return v;
}

/** Signed in, email confirmed or not (the verification screens). */
export async function requireSignedIn(path: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/login?next=${encodeURIComponent(path)}`);
  return v;
}

export type AdminViewer = { auth: Auth; admin: { id: string; name: string; firstName: string; initials: string } };

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/**
 * The admin layout: signed out (or second step not done) -> /admin/login?next=<path>. Which screens
 * open is decided per page (requireStaffPage). Every server action re-checks this on its own (features/admin/guard).
 */
export async function requireAdmin(path = "/admin"): Promise<AdminViewer> {
  const auth = await currentAuth();
  if (!auth || needsSecondStep(auth)) redirect(`/admin/login?next=${encodeURIComponent(path)}`);
  if (auth.user.kind === "BUYER") redirect("/login");
  const name = auth.user.fullName.trim() || auth.user.email;
  return { auth, admin: { id: auth.user.id, name, firstName: name.split(/\s+/)[0] ?? name, initials: initialsOf(name) } };
}

/** An id from the URL: anything that can't be a database id is simply not found. */
export function pageId(raw: string): string {
  if (!isUuid(raw)) notFound();
  return raw;
}

/** A service's 404 becomes the page's not-found screen. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
}
