// Browser client for the LEADS API. Server components never use this: they call the services in
// src/server directly. Auth lives in httpOnly cookies only, so there is no token to attach here;
// when the short-lived access token has expired, the first 401 refreshes it once and retries.
import type {
  CustomerKind,
  CustomerStage,
  DocumentKind,
  FollowUpKind,
  LeadDetail,
  ListingCategory,
  ListingDetail,
  ListingPatch,
  ListingStatus,
  Locality,
  Me,
  NotificationItem,
  NotificationSettings,
  OrderDetail,
  PaymentMethod,
  PayResult,
  ReportReason,
 VisitStatus,
} from "@/types/api";
import type { SignupSlug } from "./signup";
import type { LiveCrawl } from "@/server/modules/admin/crawl-live";
import type { BuyerState, ContactKind, ContactReveal, FoundPlace, NearbyCategory, NearbyPlace } from "@/features/buyer/types";

/** Error with the contract's status, human message and per-field errors. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: Record<string, string> | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Envelope<T> = { success: boolean; data?: T; message?: string; errors?: Record<string, string> | null };

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time, however many calls failed together. */
function refreshOnce(path: string): Promise<boolean> {
  // each page lives on one site, so only one audience ever refreshes here
  const url = path.startsWith("/api/buyer/") ? "/api/buyer/auth/refresh" : "/api/auth/refresh";
  refreshing ??= fetch(url, { method: "POST", credentials: "same-origin" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  if (res.status === 401 && !retried && !path.startsWith("/api/auth/") && !path.startsWith("/api/buyer/auth/")) {
    if (await refreshOnce(path)) return request<T>(path, init, true);
    // the buyer site answers a missing session with its phone check, never the seller login page
    if (path.startsWith("/api/buyer/")) {
      const body = (await res.json().catch(() => null)) as Envelope<T> | null;
      throw new ApiError(401, body?.message ?? "Verify your phone to continue.", body?.errors ?? null);
    }
    const login = window.location.pathname.startsWith("/admin") ? "/admin/login" : "/login";
    window.location.assign(`${login}?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !body?.success) throw new ApiError(res.status, body?.message ?? "Something went wrong. Please try again.", body?.errors ?? null);
  return body.data as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });
const get = <T>(path: string, query?: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return request<T>(s ? `${path}?${s}` : path);
};
const post = <T>(path: string, data?: unknown) => request<T>(path, json("POST", data));
const patch = <T>(path: string, data: unknown) => request<T>(path, json("PATCH", data));
const upload = <T>(path: string, fields: Record<string, string | Blob>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return request<T>(path, { method: "POST", body: form });
};

/** Agency only: what our team checks before approving the account. */
type OfficeInput = { officeAddress?: string; officePhone?: string; officeHours?: string };

// ---------------------------------------------------------------- auth

export const login = (email: string, password: string, remember: boolean) => post<{ ok: true }>("/api/auth/login", { email, password, remember });
export const register = (b: { kind: CustomerKind; displayName: string; contactPerson?: string; email: string; password: string; acceptTerms: true } & OfficeInput) => post<{ userId: string }>("/api/auth/register", b);
export const verifyEmail = (code: string) => post<{ emailVerified: true }>("/api/auth/verify-email", { code });
export const resendEmailCode = () => post<{ retryAfterSec: number }>("/api/auth/resend-email-code");
export const startPhone = (phone: string) => post<{ phoneMasked: string; retryAfterSec: number }>("/api/auth/phone", { phone });
export const verifyPhone = (otp: string) => post<{ phoneVerified: true }>("/api/auth/verify-phone", { otp });
export const resendOtp = () => post<{ retryAfterSec: number }>("/api/auth/resend-otp");
export const logout = () => post<void>("/api/auth/logout");
export const adminLogin = (email: string, password: string) => post<{ twoFactorRequired: boolean }>("/api/admin/auth/login", { email, password });
// Two-step sign-in is off for now (see src/server/auth/two-factor.ts)
// export const adminSecondStep = (code: string) => post<{ ok: true }>("/api/admin/auth/2fa", { code });
export const forgotPassword = (email: string) => post<{ ok: true }>("/api/auth/forgot-password", { email });
export const resetPassword = (token: string, password: string) => post<{ ok: true }>("/api/auth/reset-password", { token, password });
export const completeGoogleSignup = (b: { kind: CustomerKind; agencyName?: string; acceptTerms: true } & OfficeInput) => post<{ ok: true }>("/api/auth/google/complete", b);

/** Google sign-in starts with a full-page navigation, not a fetch. */
export function googleHref(opts: { type?: SignupSlug; next?: string } = {}): string {
  const p = new URLSearchParams();
  if (opts.type) p.set("type", opts.type);
  if (opts.next) p.set("next", opts.next);
  const s = p.toString();
  return `/api/auth/google${s ? `?${s}` : ""}`;
}

// ---------------------------------------------------------------- account

export const updateMe = (b: { displayName?: string; contactPerson?: string; email?: string; city?: string | null } & OfficeInput) => patch<Me>("/api/me", b);
export const changePassword = (currentPassword: string, newPassword: string) => patch<void>("/api/me/password", { currentPassword, newPassword });
export const setNotificationSettings = (b: Partial<NotificationSettings>) => patch<NotificationSettings>("/api/me/notification-settings", b);
export const deleteAccount = (password: string) => request<void>("/api/me", json("DELETE", { password }));

// ---------------------------------------------------------------- leads

export type LeadQuery = { stage?: string; listing?: string; q?: string; page?: number; pageSize?: number };
export const patchLead = (id: string, b: { customerStage?: CustomerStage; note?: string; followUpAt?: string | null; followUpKind?: FollowUpKind | null }) => patch<LeadDetail>(`/api/leads/${id}`, b);
export const reportLead = (id: string, reason: ReportReason, details?: string) => post<{ report: { status: "OPEN" } }>(`/api/leads/${id}/report`, { reason, details });

/** Download link, not a fetch. */
export function leadsExportHref(q: LeadQuery): string {
  const p = new URLSearchParams();
  if (q.stage) p.set("stage", q.stage);
  if (q.listing) p.set("listing", q.listing);
  if (q.q) p.set("q", q.q);
  const s = p.toString();
  return `/api/leads/export.csv${s ? `?${s}` : ""}`;
}

// ---------------------------------------------------------------- listings

export const createListing = (category: ListingCategory) => post<{ id: string }>("/api/listings", { category });
export const getListing = (id: string) => get<ListingDetail>(`/api/listings/${id}`);
export const patchListing = (id: string, b: ListingPatch) => patch<ListingDetail>(`/api/listings/${id}`, b);
export const submitListing = (id: string) => post<{ status: ListingStatus }>(`/api/listings/${id}/submit`);
export const listingAction = (id: string, action: "pause" | "resume" | "mark-sold") => post<{ status: ListingStatus }>(`/api/listings/${id}/status`, { action });
export const uploadListingImage = (id: string, file: File) => upload<{ image: { id: string; url: string; position: number } }>(`/api/listings/${id}/images`, { file });
export const deleteListingImage = (id: string, imageId: string) => request<void>(`/api/listings/${id}/images/${imageId}`, { method: "DELETE" });
export const reorderListingImages = (id: string, ids: string[]) => patch<void>(`/api/listings/${id}/images/order`, { ids });
export const uploadListingDocument = (id: string, kind: DocumentKind, file: File) =>
  upload<{ document: { id: string; kind: DocumentKind; fileName: string; uploadedAt: string } }>(`/api/listings/${id}/documents`, { file, kind });
export const getLocalities = (region: string, q?: string) => get<{ items: Locality[] }>("/api/localities", { region, q });

// ---------------------------------------------------------------- visits

export const answerVisit = (id: string, status: "CONFIRMED" | "CANCELLED") => patch<{ status: VisitStatus }>(`/api/visits/${id}`, { status });

// ---------------------------------------------------------------- orders

export const createOrder = (listingId: string, packagePlanId: string) => post<{ orderId: string }>("/api/orders", { listingId, packagePlanId });
export const getOrder = (id: string) => get<OrderDetail>(`/api/orders/${id}`);
export const payOrder = (id: string, method: PaymentMethod) => post<PayResult>(`/api/orders/${id}/pay`, { method });

// ---------------------------------------------------------------- notifications

export const getNotifications = (q: { type?: string; cursor?: string }) => get<{ items: NotificationItem[]; nextCursor: string | null; unread: number }>("/api/notifications", q);
export const readAllNotifications = () => post<void>("/api/notifications/read-all");
export const readNotification = (id: string) => request<void>(`/api/notifications/${id}`, { method: "PATCH" });

// ---------------------------------------------------------------- buyer site

/** Works signed out, so an expired access token looks like "signed out": try a refresh before believing it. */
export async function buyerMe(): Promise<BuyerState> {
  const me = await get<BuyerState>("/api/buyer/me");
  return !me.signedIn && (await refreshOnce("/api/buyer/me")) ? get<BuyerState>("/api/buyer/me") : me;
}
export const buyerOtp = (phone: string) => post<{ phoneMasked: string; retryAfterSec: number }>("/api/buyer/otp", { phone });
export const buyerVerify = (phone: string, otp: string, name?: string) => post<{ ok: true }>("/api/buyer/verify", { phone, otp, name });
export const buyerLogout = () => post<void>("/api/buyer/auth/logout");
export const buyerSave = (listingId: string, saved: boolean) => post<{ saved: string[] }>("/api/buyer/saved", { listingId, saved });
export const buyerContact = (listingId: string, kind: ContactKind) => post<ContactReveal>("/api/buyer/contact", { listingId, kind });
export const buyerVisit = (b: { listingId: string; day: string; slot: string; note?: string }) => post<{ ok: true }>("/api/buyer/visits", b);
export const buyerNearby = (listing: string, q: { cat?: NearbyCategory; q?: string }) => get<{ label: string; places: NearbyPlace[] }>("/api/buyer/nearby", { listing, ...q });
export const buyerPlaces = (city: string, q: string) => get<{ places: FoundPlace[] }>("/api/buyer/places", { city, q });
export const buyerSupport = (b: Record<string, unknown>) => post<{ ref: string }>("/api/buyer/support", b);

// ---------------------------------------------------------------- admin

export const addListingMediaAsAdmin = (listingId: string, file: File) => upload<{ file: { id: string; kind: "VIDEO" | "DOCUMENT"; title: string; url: string } }>(`/api/admin/listings/${listingId}/media`, { file });
export const getLiveCrawl = () => get<LiveCrawl>("/api/admin/crawlers/live");
export const addSiteImage = (file: File) => upload<{ url: string }>("/api/admin/website/images", { file });
export const addListingPhotoAsAdmin = (listingId: string, file: File) => upload<{ image: { id: string; url: string } }>(`/api/admin/listings/${listingId}/images`, { file });

// ---------------------------------------------------------------- forms we send a link to

/** The details a seller fills in from our WhatsApp message (DR-63). No account: the link is the key. */
export const sendSellerForm = (token: string, values: Record<string, string>) => request<{ received: true }>(`/api/forms/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(values) });
