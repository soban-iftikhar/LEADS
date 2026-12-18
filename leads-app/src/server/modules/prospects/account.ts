import "server-only";
import type { Prisma, User } from "@prisma/client";
import { newAccountAccess } from "@/server/access";
import { protectPhone, revealPhone } from "@/server/crypto/phone";
import { conflict } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";

/**
 * The account a seller's listing goes under when we make it from their portal ad (DR-59). If they
 * have no LEADS account yet, one is made from their WhatsApp number. Nobody can sign in to it: its
 * email is a placeholder that never receives mail. The seller claims it by signing up with their own
 * email and verifying the same WhatsApp number (claimSellerAccount), or our team puts their real
 * email on it in Users and they use "Forgot password".
 */

const DOMAIN = "@phone.leads.invalid";
const CUSTOMER_KINDS = ["OWNER", "AGENT", "AGENCY"] as const;

const placeholderEmail = (phoneHash: string) => `seller.${phoneHash.slice(0, 24).toLowerCase()}${DOMAIN}`;

/** True for an account we made for a seller that nobody has signed in to or taken over yet. */
export const isUnclaimedSeller = (u: Pick<User, "email" | "source" | "lastLoginAt" | "status">): boolean =>
  u.email.startsWith("seller.") && u.email.endsWith(DOMAIN) && u.source === "ADMIN" && !u.lastLoginAt && u.status === "ACTIVE";

/** True for an email that can't receive mail (accounts made from a phone number). */
export const isPlaceholderEmail = (email: string): boolean => email.endsWith(DOMAIN);

type Seller = { phoneHash: string; phoneEnc: string | null };

/**
 * The seller's own account, found by their number, or one made for them now. `passwordHash` is an
 * unusable hash made before the transaction (bcrypt is slow).
 */
export async function sellerAccount(tx: Prisma.TransactionClient, seller: Seller, names: { person: string; shown: string }, passwordHash: string): Promise<{ id: string; made: boolean }> {
  const holder = await tx.user.findFirst({ where: { phoneHash: seller.phoneHash, kind: { not: "BUYER" }, status: { not: "DELETED" } }, select: { id: true, kind: true, status: true } });
  if (holder?.kind === "STAFF") throw conflict("This number belongs to someone on our team.");
  if (holder?.status === "SUSPENDED") throw conflict("This seller's account is blocked. Unblock it in Users first.");
  if (holder) return { id: holder.id, made: false };
  const local = revealPhone(seller.phoneEnc);
  if (!local) throw conflict("We no longer have this seller's number.");
  const u = await tx.user.create({
    data: {
      email: placeholderEmail(seller.phoneHash),
      fullName: names.person,
      passwordHash,
      source: "ADMIN",
      ...newAccountAccess("OWNER"),
      ...protectPhone(local),
      customer: { create: { displayName: names.shown } },
    },
    select: { id: true },
  });
  return { id: u.id, made: true };
}

/**
 * Called when a customer verifies a WhatsApp number: if we made a seller account from that number
 * and nobody has used it, its listings, packages, leads and notices move to the customer, and the
 * made-up account is retired. Verifying the number proves the listings are theirs. Returns how many
 * listings moved (0 when there was nothing to claim).
 */
export async function claimSellerAccount(tx: Prisma.TransactionClient, user: Pick<User, "id" | "kind">, phoneHash: string, ip?: string): Promise<number> {
  if (!(CUSTOMER_KINDS as readonly string[]).includes(user.kind)) return 0;
  const old = await tx.user.findFirst({
    where: { phoneHash, id: { not: user.id }, kind: { in: [...CUSTOMER_KINDS] } },
    select: { id: true, email: true, source: true, lastLoginAt: true, status: true },
  });
  if (!old || !isUnclaimedSeller(old)) return 0;
  const listings = await tx.listing.updateMany({ where: { customerId: old.id }, data: { customerId: user.id } });
  await tx.order.updateMany({ where: { customerId: old.id }, data: { customerId: user.id } });
  await tx.lead.updateMany({ where: { customerId: old.id }, data: { customerId: user.id } });
  await tx.notification.updateMany({ where: { userId: old.id }, data: { userId: user.id } });
  await tx.prospectOutreach.updateMany({ where: { convertedUserId: old.id }, data: { convertedUserId: user.id } });
  // the number moves to the customer, so the retired account lets go of it (and of its unique email)
  // (it was never signed in to, so it has no sessions to end)
  await tx.user.update({ where: { id: old.id }, data: { status: "DELETED", deletedAt: new Date(), phoneHash: null, phoneEnc: null, email: `retired.${old.id}${DOMAIN}` } });
  await audit(tx, {
    actorId: user.id,
    action: "user.claimed",
    entity: "user",
    entityId: old.id,
    after: { claimedBy: user.id, listings: listings.count },
    summary: `Took over the seller account made from their WhatsApp number (${listings.count} ${listings.count === 1 ? "listing" : "listings"})`,
    ip,
  });
  return listings.count;
}
