import "server-only";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import { Prisma, type ProspectStatus } from "@prisma/client";
import { SIZE_UNIT } from "@/lib/labels";
import { formatPkr } from "@/lib/format";
import { propertyType, typesForForm } from "@/lib/property-types";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { draftFromAd } from "@/server/integrations/gemini";
import { mediaStore } from "@/server/integrations/media";
import { audit } from "@/server/modules/audit/service";
import { unusableHash } from "@/server/modules/auth/service";
import { factLines } from "@/server/modules/forms/rules";
import type { SellerAnswers } from "@/server/modules/forms/schema";
import { factsFor } from "@/server/modules/listings/facts";
import { listingSlug } from "@/server/modules/listings/service";
import { listingTitle, toSqft } from "@/server/modules/listings/rules";
import { preparePhoto } from "@/server/modules/listings/uploads";
import { notifyUser } from "@/server/modules/notifications/service";
import { cleanAdText } from "@/server/modules/prospects/ad-text";
import { sellerAccount } from "@/server/modules/prospects/account";
import { adSize, adType, photoUrls, pickType, privateAddress, sellerName } from "@/server/modules/prospects/rules";
import type { AdminActor } from "./guard";
import { portalFilter } from "./options";

/**
 * A seller who said yes to our invite gets their portal ad on LEADS (DR-59). Gemini rewrites the
 * ad's text and picks the property type; price, size, area and rooms come from the ad itself; its
 * photos are copied to our store. A seller who filled in our form (DR-63) corrects and completes the
 * ad: their answers win. The listing goes to the Review queue under the seller's own
 * account (made from their number when they have none), so nothing is shown before staff approve it.
 */

/** Got our invite and hasn't said no: their listing can be made. */
const READY: ProspectStatus[] = ["CONTACTED", "REPLIED", "INTERESTED", "FORM_SENT", "NO_REPLY"];
export const canMakeListing = (status: ProspectStatus): boolean => READY.includes(status);

const MAX_PHOTOS = 10;
const PARALLEL = 4;
const PHOTO_TIMEOUT_MS = 15_000;
const PHOTO_MAX_BYTES = 15 * 1024 * 1024;

export type MadeListing = { listingId: string; title: string; photos: number; newAccount: boolean; ai: boolean };

/** What the toast says once the listing is made. */
export const madeListingMessage = (m: MadeListing): string =>
  `${m.title} is in the Review queue${m.photos ? ` with ${m.photos} ${m.photos === 1 ? "photo" : "photos"}` : " without photos"}${m.ai ? "" : ". AI is off, so it uses the ad's own words"}.`;

/** Why a prospect can't get a listing now, or null when it can. */
function refusal(p: { status: ProspectStatus; convertedListingId: string | null; contact: { dnc: boolean } }): string | null {
  if (p.convertedListingId || p.status === "CONVERTED") return "This seller's listing is already made.";
  if (p.contact.dnc || p.status === "STOPPED") return "This seller asked us to stop messaging them.";
  if (p.status === "DECLINED") return "This seller said no.";
  if (p.status === "SELECTED") return "Our invite hasn't reached this seller yet.";
  return null;
}

/** The seller's newest answers to our form, if they sent it. */
async function answersOf(prospectId: string): Promise<SellerAnswers | null> {
  const s = await prisma.formSubmission.findFirst({ where: { formLink: { prospectOutreachId: prospectId } }, orderBy: { createdAt: "desc" }, select: { data: true } });
  // written by submitSellerForm, already checked there
  return (s?.data as SellerAnswers | undefined) ?? null;
}

/** `actor` is null when the seller's own form makes the listing. */
export async function makeProspectListing(actor: AdminActor | null, prospectId: string, opts: { messageId?: string } = {}): Promise<MadeListing> {
  const p = await prisma.prospectOutreach.findUnique({
    where: { id: prospectId },
    select: {
      id: true,
      status: true,
      convertedListingId: true,
      contact: { select: { id: true, phoneHash: true, phoneEnc: true, name: true, dnc: true } },
      masterListing: {
        select: {
          id: true,
          platform: true,
          url: true,
          title: true,
          description: true,
          category: true,
          purpose: true,
          pricePkr: true,
          sizeValue: true,
          sizeUnit: true,
          sizeSqft: true,
          locationText: true,
          bedrooms: true,
          bathrooms: true,
          builtYear: true,
          isFurnished: true,
          amenities: true,
          sellerName: true,
          agencyName: true,
          isAgency: true,
          latitude: true,
          longitude: true,
          imageUrls: true,
          regionId: true,
          localityId: true,
        },
      },
    },
  });
  if (!p) throw notFound("We couldn't find that seller.");
  const no = refusal(p);
  if (no) throw conflict(no);

  const ad = p.masterListing;
  const told = await answersOf(p.id);
  const picked = told && propertyType(told.subType);
  const kind = picked ? { form: picked.form, type: picked.slug } : adType(ad.category, `${ad.title} ${ad.description ?? ""}`);
  if (!kind) throw conflict("We don't list this kind of property.");
  const size = told ? { value: Number(told.sizeValue), unit: told.sizeUnit } : adSize(Number(ad.sizeValue), ad.sizeUnit, Number(ad.sizeSqft));
  if (!size) throw conflict("The ad doesn't say how big the property is. Send the seller our form to ask.");
  const pricePkr = told ? BigInt(told.pricePkr) : ad.pricePkr;
  if (pricePkr <= BigInt(0)) throw conflict("The ad has no price. Send the seller our form to ask.");
  const localityId = told?.localityId ?? ad.localityId;
  // a listing in review needs its area (also a CHECK in the database)
  const area = localityId ? await prisma.locality.findFirst({ where: { id: localityId, ...(told || !ad.regionId ? {} : { regionId: ad.regionId }) }, select: { id: true, name: true, region: { select: { id: true, name: true, active: true } } } }) : null;
  if (!area) throw conflict(`We couldn't match the ad's area (${ad.locationText}) to our list of areas. Send the seller our form: they pick the area there.`);
  const region = area.region;
  if (!region.active) throw conflict("We don't list properties in this ad's city yet.");

  // Gemini and the photos take seconds, so they happen before the transaction
  const words = [ad.description, told?.description].filter(Boolean).join("\n\n");
  const draft = await draftFromAd({
    title: ad.title,
    description: words,
    form: kind.form,
    types: typesForForm(kind.form).map((t) => t.slug),
    city: region.name,
    area: area.name,
    size: `${size.value} ${SIZE_UNIT[size.unit] ?? size.unit}`,
    price: formatPkr(pricePkr),
    bedrooms: told ? told.bedrooms : ad.bedrooms,
    bathrooms: told ? told.bathrooms : ad.bathrooms,
    features: [...ad.amenities, ...(told ? factLines(told) : [])],
  });
  const facts = factsFor(
    kind.form,
    told ?? {
      bedrooms: ad.bedrooms ?? draft?.bedrooms ?? null,
      bathrooms: ad.bathrooms ?? draft?.bathrooms ?? null,
      yearBuilt: ad.builtYear,
      furnishing: ad.isFurnished ? "FURNISHED" : null,
      isCorner: draft?.corner === true,
      isParkFacing: draft?.parkFacing === true,
    },
  );
  const description = cleanAdText(draft?.description || words);
  const listingId = crypto.randomUUID();
  const photos = await copyPhotos(photoUrls(ad.imageUrls, ad.url, MAX_PHOTOS), listingId);
  const passwordHash = await unusableHash();
  const person = sellerName(told?.name, p.contact.name, ad.sellerName, ad.agencyName);
  const shown = ad.isAgency ? sellerName(ad.agencyName, person) : person;
  const title = listingTitle(kind.form, size.value, size.unit);
  // the portal's pin is where the portal put the ad, so it goes when the seller picks another area
  const pin = localityId === ad.localityId || !ad.localityId;
  const portal = (await portalFilter()).find((o) => o.value === ad.platform)?.label ?? ad.platform;

  try {
    return await prisma.$transaction(async (tx) => {
      // taken first, so two people pressing at once make one listing
      const taken = await tx.prospectOutreach.updateMany({ where: { id: p.id, convertedListingId: null, status: { in: READY } }, data: { status: "CONVERTED", convertedListingId: listingId } });
      if (!taken.count) throw conflict("This seller's listing is already made.");
      const account = await sellerAccount(tx, p.contact, { person, shown }, passwordHash);
      await tx.listing.create({
        data: {
          id: listingId,
          customerId: account.id,
          source: "PROSPECT_CONVERTED",
          masterListingId: ad.id,
          slug: listingSlug(title, area.name),
          title,
          description: description || null,
          category: kind.form,
          subType: told ? kind.type : pickType(kind.form, kind.type, draft?.type),
          purpose: ad.purpose === "rent" ? "RENT" : "SALE",
          pricePkr,
          sizeValue: new Prisma.Decimal(size.value),
          sizeUnit: size.unit,
          sizeSqft: new Prisma.Decimal(toSqft(size.value, size.unit)),
          regionId: region.id,
          localityId: area.id,
          addressText: told?.addressText || null,
          lat: pin ? ad.latitude : null,
          lng: pin ? ad.longitude : null,
          ...facts,
          amenities: [],
          status: "UNDER_REVIEW",
        },
      });
      if (photos.length) await tx.listingImage.createMany({ data: photos.map((s, position) => ({ listingId, cloudinaryId: s.id, url: s.url, position })) });
      await tx.listingStatusEvent.create({ data: { listingId, status: "UNDER_REVIEW" } });
      await tx.prospectOutreach.update({ where: { id: p.id }, data: { convertedUserId: account.id } });
      // a seller with a listing is a customer now: their number is no longer purged with old ads
      await tx.contact.update({ where: { id: p.contact.id }, data: { purgeAt: null } });
      if (opts.messageId) await tx.message.updateMany({ where: { id: opts.messageId, needsReview: true }, data: { needsReview: false, intent: "INTERESTED" } });
      await notifyUser(tx, account.id, "LISTING_IN_REVIEW", { listingId, listingTitle: title, localityName: area.name });
      await audit(tx, {
        actorId: actor?.id ?? null,
        action: "prospect.converted",
        entity: "listing",
        entityId: listingId,
        after: { prospectId: p.id, masterListingId: ad.id, customerId: account.id, newAccount: account.made, photos: photos.length, ai: !!draft, form: !!told },
        summary: `Made ${title} in ${area.name} from ${person}'s ${portal} ad${told ? " and their form" : ""}`,
        ip: actor?.ip,
      });
      return { listingId, title, photos: photos.length, newAccount: account.made, ai: !!draft };
    });
  } catch (e) {
    // the photos of a listing that wasn't made
    const store = await mediaStore().catch(() => null);
    await Promise.all(photos.map((s) => store?.remove(s.id, "image").catch(() => {})));
    throw e;
  }
}

/** The ad's photos in our store, in the ad's order; one that can't be fetched or isn't a usable photo is left out. */
async function copyPhotos(urls: string[], listingId: string): Promise<{ id: string; url: string }[]> {
  if (!urls.length) return [];
  const store = await mediaStore().catch(() => null);
  if (!store) return []; // no uploads here: staff add photos later
  const stored: ({ id: string; url: string } | null)[] = urls.map(() => null);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < urls.length; i = next++) {
      const url = urls[i];
      const data = url ? await fetchPhoto(url) : null;
      if (!data) continue;
      try {
        stored[i] = await store.putImage(await preparePhoto(new File([new Uint8Array(data)], "photo")), `listings/${listingId}`);
      } catch {
        // too small, not a photo, or the store refused it
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, urls.length) }, worker));
  return stored.filter((s): s is { id: string; url: string } => !!s);
}

/** One photo from the portal: a public host only, no redirects, an image, not too big. */
async function fetchPhoto(url: string): Promise<Buffer | null> {
  try {
    const addresses = await dns.lookup(new URL(url).hostname, { all: true });
    if (!addresses.length || addresses.some((a) => privateAddress(a.address, a.family))) return null;
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS), headers: { Accept: "image/*" } });
    if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) return null;
    if (Number(r.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES) return null;
    const data = Buffer.from(await r.arrayBuffer());
    return data.length > PHOTO_MAX_BYTES ? null : data;
  } catch {
    return null;
  }
}
