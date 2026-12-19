import "server-only";
import crypto from "node:crypto";
import type { Prisma, ProspectStatus } from "@prisma/client";
import { propertyType } from "@/lib/property-types";
import { prisma } from "@/server/db";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { linkForPeople } from "@/server/people-link";
import type { AdminActor } from "@/server/modules/admin/guard";
import { makeProspectListing } from "@/server/modules/admin/prospect-listing";
import { audit } from "@/server/modules/audit/service";
import { valuesFromAd } from "./rules";
import type { SellerAnswers } from "./schema";

/**
 * The form a seller opens from our WhatsApp message after saying yes (DR-63). It has the same fields
 * their kind of property has in our listing form, filled with what their portal ad says, so they
 * only add what is missing. Once sent, the listing is made from the ad and their answers and waits
 * in the Review queue. The worker makes the link (python-service leads/agents/replies.py
 * seller_form); only a hash of its token is stored.
 */

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;
export const hashFormToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** Sellers whose answers still lead to a listing. */
const OPEN: ProspectStatus[] = ["CONTACTED", "REPLIED", "INTERESTED", "FORM_SENT", "NO_REPLY", "DECLINED"];

const LINK = {
  id: true,
  kind: true,
  expiresAt: true,
  openedAt: true,
  submittedAt: true,
  contact: { select: { dnc: true } },
  prospectOutreach: { select: { id: true, status: true, masterListingId: true } },
} satisfies Prisma.FormLinkSelect;

async function linkFor(token: string) {
  if (!TOKEN.test(token)) return null;
  const l = await prisma.formLink.findUnique({ where: { tokenHash: hashFormToken(token) }, select: LINK });
  return l?.kind === "PROSPECT_DETAILS" && l.prospectOutreach ? { ...l, prospect: l.prospectOutreach } : null;
}
type Link = NonNullable<Awaited<ReturnType<typeof linkFor>>>;

/** Why a link no longer takes answers, or null when it does. */
const closed = (l: Link): "sent" | "gone" | null =>
  l.submittedAt || l.prospect.status === "CONVERTED" ? "sent" : l.contact.dnc || l.expiresAt <= new Date() || !OPEN.includes(l.prospect.status) ? "gone" : null;

export type Area = { id: string; name: string; regionId: string };
export type SellerForm = { state: "gone" | "sent" } | { state: "open"; title: string; values: Record<string, string>; cities: { id: string; name: string }[]; areas: Area[] };

export async function openSellerForm(token: string, opts: { seen: boolean }): Promise<SellerForm> {
  const l = await linkFor(token);
  if (!l) return { state: "gone" };
  const state = closed(l);
  if (state) return { state };
  const [ad, areas] = await Promise.all([
    prisma.masterListing.findUnique({
      where: { id: l.prospect.masterListingId },
      select: { title: true, description: true, category: true, pricePkr: true, sizeValue: true, sizeUnit: true, sizeSqft: true, regionId: true, localityId: true, bedrooms: true, bathrooms: true, zameenFloors: true, floorLevel: true, builtYear: true, isFurnished: true, amenities: true },
    }),
    prisma.locality.findMany({ where: { active: true, archivedAt: null, region: { active: true } }, orderBy: { name: "asc" }, select: { id: true, name: true, region: { select: { id: true, name: true } } } }),
  ]);
  if (!ad) return { state: "gone" };
  if (opts.seen && !l.openedAt) await prisma.formLink.update({ where: { id: l.id }, data: { openedAt: new Date() } });
  const cities = [...new Map(areas.map((a) => [a.region.id, a.region])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const values = valuesFromAd({ ...ad, sizeValue: Number(ad.sizeValue), sizeSqft: Number(ad.sizeSqft) });
  // an area or city we switched off since the crawl has to be picked again
  if (!areas.some((a) => a.id === values.localityId)) values.localityId = "";
  if (!cities.some((c) => c.id === values.regionId)) values.regionId = cities.length === 1 ? cities[0]!.id : "";
  return { state: "open", title: ad.title, values, cities, areas: areas.map((a) => ({ id: a.id, name: a.name, regionId: a.region.id })) };
}

/** Saves the answers, once. Returns the prospect to make a listing for (buildFromForm). */
export async function submitSellerForm(token: string, input: SellerAnswers): Promise<string> {
  const l = await linkFor(token);
  if (!l) throw notFound("This link doesn't work. Reply to our WhatsApp message and we'll send a new one.");
  const state = closed(l);
  if (state === "sent") throw conflict("We already have your details. Thank you.");
  if (state) throw conflict("This link has expired. Reply to our WhatsApp message and we'll send a new one.");
  if (!propertyType(input.subType)) throw badInput({ subType: "Pick the kind of property" });
  const area = await prisma.locality.findFirst({ where: { id: input.localityId, active: true, archivedAt: null, region: { active: true } }, select: { id: true } });
  if (!area) throw badInput({ localityId: "Pick the area from the list" });
  const { name, subType, pricePkr, sizeValue, sizeUnit, localityId, addressText, description, bedrooms, bathrooms, parkingSpaces, storeys, floor, totalFloors, yearBuilt, furnishing, approvedBy, possession, installments, isCorner, isParkFacing, isBoulevard } = input;
  const data: SellerAnswers = { name, subType, pricePkr, sizeValue, sizeUnit, localityId, addressText, description, bedrooms, bathrooms, parkingSpaces, storeys, floor, totalFloors, yearBuilt, furnishing, approvedBy, possession, installments, isCorner, isParkFacing, isBoulevard };
  await prisma.$transaction(async (tx) => {
    // taken first: two taps on Send are one submission
    const { count } = await tx.formLink.updateMany({ where: { id: l.id, submittedAt: null, expiresAt: { gt: new Date() } }, data: { submittedAt: new Date() } });
    if (!count) throw conflict("We already have your details. Thank you.");
    await tx.formSubmission.create({ data: { formLinkId: l.id, data } });
    await tx.prospectOutreach.updateMany({ where: { id: l.prospect.id, status: { in: OPEN } }, data: { status: "INTERESTED" } });
    // their yes needs nobody's answer any more
    await tx.message.updateMany({ where: { prospectOutreachId: l.prospect.id, direction: "IN", needsReview: true, intent: "INTERESTED" }, data: { needsReview: false } });
    await audit(tx, { actorId: null, action: "prospect.form_filled", entity: "masterListing", entityId: l.prospect.masterListingId, after: { prospectId: l.prospect.id }, summary: "A seller filled in their property's details" });
  });
  return l.prospect.id;
}

/**
 * Asks the worker to send a seller their form. It makes the link and the message, and the seller
 * goes to "Form sent" once it is written. Returns the job, so an undo can take it back.
 */
export async function requestSellerForm(tx: Prisma.TransactionClient, actorId: string, prospectId: string): Promise<string> {
  const formUrl = linkForPeople("panel", "/f");
  if (!formUrl) throw conflict("This admin runs on your own computer, so the seller couldn't open the link. Send the form from the live admin site.");
  const p = await tx.prospectOutreach.findUnique({ where: { id: prospectId }, select: { status: true, contact: { select: { dnc: true, phoneEnc: true } } } });
  if (!p) throw notFound("We couldn't find that seller.");
  if (p.status === "CONVERTED") throw conflict("This seller's listing is already made.");
  if (p.contact.dnc || p.status === "STOPPED") throw conflict("This seller asked us to stop messaging them.");
  if (p.status === "SELECTED") throw conflict("Our invite hasn't reached this seller yet.");
  if (!p.contact.phoneEnc) throw conflict("We no longer have this seller's number.");
  const waiting = await tx.jobRequest.findFirst({ where: { type: "SEND_MESSAGE", status: "PENDING", AND: [{ payload: { path: ["kind"], equals: "seller_form" } }, { payload: { path: ["prospectOutreachId"], equals: prospectId } }] }, select: { id: true } });
  if (waiting) return waiting.id;
  return (await tx.jobRequest.create({ data: { type: "SEND_MESSAGE", payload: { kind: "seller_form", prospectOutreachId: prospectId, formUrl }, requestedById: actorId }, select: { id: true } })).id;
}

/** Send form on the Selection list. */
export async function sendSellerForm(actor: AdminActor, prospectId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await requestSellerForm(tx, actor.id, prospectId);
    const p = await tx.prospectOutreach.findUniqueOrThrow({ where: { id: prospectId }, select: { masterListingId: true, masterListing: { select: { title: true } } } });
    await audit(tx, { actorId: actor.id, action: "prospect.form_sent", entity: "masterListing", entityId: p.masterListingId, after: { prospectId }, summary: `Sent the details form to the seller of ${p.masterListing.title}`, ip: actor.ip });
  });
}

/**
 * Makes the listing after the seller has their thank-you. If that fails (photos, AI, an unexpected
 * error) nothing is lost: the seller stays under "Said yes" and Make listing uses the saved answers.
 */
export async function buildFromForm(prospectId: string): Promise<void> {
  try {
    await makeProspectListing(null, prospectId);
  } catch (e) {
    console.error("[forms] listing not made, waiting for our team:", String(e).slice(0, 300));
  }
}
