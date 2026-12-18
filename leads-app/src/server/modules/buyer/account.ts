import "server-only";
import type { User } from "@prisma/client";
import { checkCode, issueCode } from "@/server/auth/codes";
import type { IssuedTokens } from "@/server/auth/cookies";
import type { Auth } from "@/server/auth/session";
import { createSession } from "@/server/auth/session";
import { phoneHashOf, protectPhone, revealPhone, sealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { ON_SITE } from "@/server/db/soft-delete";
import { hashIp } from "@/server/http/client-ip";
import { AppError, conflict, isUniqueViolation, notFound } from "@/server/http/errors";
import { deliverSecret } from "@/server/modules/auth/delivery";
import { unusableHash } from "@/server/modules/auth/service";
import { notifyUser } from "@/server/modules/notifications/service";
import { visitWhen } from "@/server/modules/visits/service";
import { sendWhatsAppCode } from "@/server/modules/messaging/whatsapp/client";
import { listingRef, phoneLocal, slotText, whatsappDraft, whatsappHref } from "@/features/buyer/format";
import type { BuyerState, ContactKind, ContactReveal } from "@/features/buyer/types";
import { maskPhone } from "@/lib/format";

/**
 * Buyers sign in with their phone alone (DESIGN_GUIDE 5.12): a WhatsApp code, then a normal
 * session (DR-45). A buyer account is created on the first code; its email is a placeholder that
 * can never receive mail, because buyers have no email login.
 *
 * Seller numbers are released only here, after the session and its verified phone are checked.
 */

/** Also used when our team adds a buyer by hand (admin/buyers.ts), so they sign in the same way. */
export const placeholderEmail = (hash: string) => `buyer.${hash.slice(0, 24).toLowerCase()}@phone.leads.invalid`;

/** Step 1: send a code to the number. A seller with the same number gets a separate buyer account. */
export async function startBuyerPhone(localPhone: string): Promise<{ phoneMasked: string; retryAfterSec: number }> {
  const hash = phoneHashOf(localPhone);
  let user = await prisma.user.findFirst({ where: { kind: "BUYER", OR: [{ phoneHash: hash }, { email: placeholderEmail(hash) }] } });
  if (user && user.status !== "ACTIVE") throw new AppError(403, "This account is not active. Contact us for help.");
  if (!user) {
    try {
      user = await prisma.user.create({
        data: { email: placeholderEmail(hash), fullName: "", passwordHash: await unusableHash(), kind: "BUYER", status: "ACTIVE", buyer: { create: { name: "" } } },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      user = await prisma.user.findUniqueOrThrow({ where: { email: placeholderEmail(hash) } });
    }
  }
  const { code, retryAfterSec } = await issueCode(user.id, "PHONE_OTP", { channel: "WHATSAPP", pendingEnc: sealPhone(localPhone) });
  await deliverSecret("WhatsApp code", maskPhone(localPhone), code, () => sendWhatsAppCode(localPhone, code));
  return { phoneMasked: maskPhone(localPhone), retryAfterSec };
}

/** Step 2: the code is right, so the number is verified and the buyer is signed in. */
export async function verifyBuyerPhone(localPhone: string, otp: string, name: string | undefined, ctx: { userAgent: string | null; ip: string }): Promise<IssuedTokens> {
  const hash = phoneHashOf(localPhone);
  const user = await prisma.user.findFirst({ where: { kind: "BUYER", OR: [{ phoneHash: hash }, { email: placeholderEmail(hash) }] } });
  if (!user) throw new AppError(410, "That code has expired. Send a new one.");
  const t = await checkCode(user.id, ["PHONE_OTP"], otp);
  if (revealPhone(t.pendingEnc) !== localPhone) throw new AppError(410, "That code has expired. Send a new one.");
  const { phoneHash, phoneEnc } = protectPhone(localPhone);
  const fullName = name?.trim() || user.fullName;
  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { phoneHash, phoneEnc, phoneVerifiedAt: user.phoneVerifiedAt ?? new Date(), fullName, lastLoginAt: new Date() } }),
      prisma.buyerProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, name: fullName }, update: name?.trim() ? { name: fullName } : {} }),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("This number is already on another account.", { otp: "This number is already on another LEADS account." });
    throw e;
  }
  return createSession(user, { remember: true, userAgent: ctx.userAgent, ipHash: hashIp(ctx.ip) });
}

const verified = (auth: Auth | null): auth is Auth => !!auth?.user.phoneVerifiedAt;

export async function buyerState(auth: Auth | null): Promise<BuyerState> {
  if (!auth) return { signedIn: false, verified: false, name: null, phoneMasked: null, saved: [] };
  const saved = await prisma.savedListing.findMany({ where: { buyerUserId: auth.user.id }, select: { listingId: true }, orderBy: { createdAt: "desc" } });
  const local = revealPhone(auth.user.phoneEnc);
  return {
    signedIn: true,
    verified: verified(auth),
    name: auth.user.fullName || null,
    phoneMasked: local ? maskPhone(local) : null,
    saved: saved.map((s) => s.listingId),
  };
}

function requireVerified(auth: Auth | null): asserts auth is Auth {
  if (!verified(auth)) throw new AppError(401, "Verify your phone to contact sellers.", { requiresPhone: "true" });
}

async function liveListing(id: string) {
  const l = await prisma.listing.findFirst({
    where: { id, status: "APPROVED", ...ON_SITE },
    select: { id: true, title: true, customer: { select: { id: true, email: true, phoneEnc: true } }, locality: { select: { name: true } }, region: { select: { name: true } } },
  });
  if (!l) throw notFound("This property is no longer on sale.");
  return l;
}

export async function setSaved(auth: Auth | null, listingId: string, saved: boolean): Promise<{ saved: string[] }> {
  requireVerified(auth);
  if (saved) {
    await liveListing(listingId);
    await prisma.savedListing.upsert({ where: { buyerUserId_listingId: { buyerUserId: auth.user.id, listingId } }, create: { buyerUserId: auth.user.id, listingId }, update: {} });
  } else {
    await prisma.savedListing.deleteMany({ where: { buyerUserId: auth.user.id, listingId } });
  }
  const rows = await prisma.savedListing.findMany({ where: { buyerUserId: auth.user.id }, select: { listingId: true }, orderBy: { createdAt: "desc" } });
  return { saved: rows.map((r) => r.listingId) };
}

const KIND_ROW: Record<ContactKind, "NUMBER" | "WHATSAPP" | "EMAIL"> = { number: "NUMBER", whatsapp: "WHATSAPP", email: "EMAIL" };

/** The seller's contact details, for a signed-in buyer with a verified phone. Every reveal is logged. */
export async function revealContact(auth: Auth | null, listingId: string, kind: ContactKind): Promise<ContactReveal> {
  requireVerified(auth);
  const l = await liveListing(listingId);
  const phone = revealPhone(l.customer.phoneEnc);
  if (!phone) throw new AppError(409, "The seller's number is not available right now. Book a visit instead.");
  await prisma.buyerContact.create({ data: { listingId, buyerUserId: auth.user.id, kind: KIND_ROW[kind] } });
  const email = l.customer.email.endsWith(".invalid") ? null : l.customer.email;
  const locality = l.locality?.name ?? l.region.name;
  return { phone: phone, phoneLocal: phoneLocal(phone), whatsapp: whatsappHref(phone, whatsappDraft(l.title, locality, listingRef(l.id))), email };
}

/** Next 7 days in Karachi time, as YYYY-MM-DD. */
export function visitDays(now = new Date()): string[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(now.getTime() + (i + 1) * 86_400_000)));
}

export async function requestVisit(auth: Auth | null, input: { listingId: string; day: string; slot: string; note?: string }): Promise<{ ok: true }> {
  requireVerified(auth);
  const l = await liveListing(input.listingId);
  if (!visitDays().includes(input.day)) throw new AppError(422, "Pick one of the next 7 days.", { day: "Pick one of the next 7 days." });
  try {
    const day = new Date(`${input.day}T00:00:00Z`);
    await prisma.$transaction(async (tx) => {
      await tx.visitRequest.create({ data: { listingId: l.id, buyerUserId: auth.user.id, day, slot: input.slot, note: input.note?.trim() || null } });
      await notifyUser(tx, l.customer.id, "VISIT_REQUESTED", { buyerName: auth.user.fullName || "A buyer", when: visitWhen({ day, slot: input.slot }), listingTitle: l.title, localityName: l.locality?.name ?? l.region.name });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // the same request twice is still one request
  }
  return { ok: true };
}

export type SavedPage = {
  saved: string[];
  visits: { id: string; listingId: string; title: string; href: string; when: string; status: string }[];
  contacted: { listingId: string; title: string; href: string; when: string; kind: string }[];
};

export async function savedPage(user: Pick<User, "id">): Promise<SavedPage> {
  const [saved, visits, contacts] = await Promise.all([
    prisma.savedListing.findMany({ where: { buyerUserId: user.id }, select: { listingId: true }, orderBy: { createdAt: "desc" } }),
    prisma.visitRequest.findMany({ where: { buyerUserId: user.id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, day: true, slot: true, status: true, listing: { select: { id: true, slug: true, title: true, locality: { select: { name: true } } } } } }),
    prisma.buyerContact.findMany({ where: { buyerUserId: user.id }, orderBy: { createdAt: "desc" }, take: 60, select: { kind: true, createdAt: true, listing: { select: { id: true, slug: true, title: true, locality: { select: { name: true } } } } } }),
  ]);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short" });
  const seen = new Set<string>();
  return {
    saved: saved.map((s) => s.listingId),
    visits: visits.map((v) => ({
      id: v.id,
      listingId: v.listing.id,
      title: `${v.listing.title}, ${v.listing.locality?.name ?? ""}`.replace(/, $/, ""),
      href: `/property/${v.listing.slug}`,
      when: `${day.format(v.day)} · ${slotText(v.slot)}`,
      status: v.status === "CONFIRMED" ? "Confirmed" : v.status === "CANCELLED" ? "Cancelled" : "Requested",
    })),
    contacted: contacts
      .filter((c) => !seen.has(c.listing.id) && seen.add(c.listing.id))
      .slice(0, 20)
      .map((c) => ({
        listingId: c.listing.id,
        title: `${c.listing.title}, ${c.listing.locality?.name ?? ""}`.replace(/, $/, ""),
        href: `/property/${c.listing.slug}`,
        when: when.format(c.createdAt),
        kind: { NUMBER: "Saw number", WHATSAPP: "WhatsApp", EMAIL: "Email" }[c.kind] ?? c.kind,
      })),
  };
}
