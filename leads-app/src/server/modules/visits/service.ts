import "server-only";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { slotText } from "@/features/buyer/format";
import type { VisitItem, VisitStatus } from "@/types/api";

/**
 * Visits buyers asked for on leads.pk, seen by the seller of the listing. Scoped by the listing's
 * customer in every query: another seller's visit is not found. The buyer agreed to share their
 * number with this seller by asking for the visit.
 */

const LIMIT = 200;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** Today in Karachi as a date-only value, the way visit days are stored. */
export function today(now = new Date()): Date {
  return new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)}T00:00:00Z`);
}

export const visitWhen = (v: { day: Date; slot: string }) => `${day.format(v.day)}, ${slotText(v.slot)}`;

/** Upcoming visits first (soonest on top), then past ones. */
export async function listVisits(customerId: string): Promise<{ upcoming: VisitItem[]; past: VisitItem[] }> {
  const rows = await prisma.visitRequest.findMany({
    where: { listing: { customerId } },
    orderBy: [{ day: "desc" }, { slot: "desc" }],
    take: LIMIT,
    select: {
      id: true,
      day: true,
      slot: true,
      note: true,
      status: true,
      listing: { select: { id: true, title: true, locality: { select: { name: true } } } },
      buyer: { select: { fullName: true, phoneEnc: true } },
    },
  });
  const from = today().getTime();
  const item = (v: (typeof rows)[number]): VisitItem => ({
    id: v.id,
    buyerName: v.buyer.fullName || "Buyer",
    phone: revealPhone(v.buyer.phoneEnc),
    when: visitWhen(v),
    note: v.note,
    status: v.status as VisitStatus,
    past: v.day.getTime() < from,
    listing: { id: v.listing.id, title: v.listing.title, localityName: v.listing.locality?.name ?? "" },
  });
  return { upcoming: rows.filter((v) => v.day.getTime() >= from).map(item).reverse(), past: rows.filter((v) => v.day.getTime() < from).map(item) };
}

/** The seller says yes or no. The buyer sees the answer on their Saved page. */
export async function decideVisit(customerId: string, id: string, status: "CONFIRMED" | "CANCELLED"): Promise<{ status: VisitStatus }> {
  const { count } = await prisma.visitRequest.updateMany({ where: { id, listing: { customerId }, day: { gte: today() } }, data: { status } });
  if (count) return { status };
  if (await prisma.visitRequest.findFirst({ where: { id, listing: { customerId } }, select: { id: true } })) throw conflict("This visit is in the past.");
  throw notFound();
}
