import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProspectStatus } from "@prisma/client";
import { ALL_GRANTS } from "@/lib/access/modules";
import { protectPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { makeProspectListing } from "@/server/modules/admin/prospect-listing";
import { startPhone, verifyPhone } from "@/server/modules/auth/phone";
import { insertUser, resetIdentity } from "./db";

// the keys come before anything reads the environment; the WhatsApp codes are caught here instead of sent
const sent = vi.hoisted(() => {
  process.env.PHONE_HASH_PEPPER = Buffer.alloc(32, 1).toString("base64");
  process.env.PHONE_ENC_KEY = Buffer.alloc(32, 2).toString("base64");
  process.env.OTP_PEPPER = Buffer.alloc(32, 3).toString("base64");
  return [] as string[];
});
vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async (_what: string, _to: string, code: string) => void sent.push(code) }));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));
vi.mock(import("@/server/integrations/gemini"), async (original) => ({
  ...(await original()),
  draftFromAd: async () => ({ description: "A brand new house near the park. Call 0300-1234567 today.", type: "house", bedrooms: 4, bathrooms: null, corner: true, parkFacing: null }),
}));

const PHONE = "03001234567";
const made: { contacts: string[]; ads: string[] } = { contacts: [], ads: [] };

/** A region and area, a seller's contact and OLX ad, and our invite to them. */
async function world(opts: { status?: ProspectStatus; dnc?: boolean } = {}) {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city", active: true }, update: { active: true } });
  const where = { regionId: region.id, slug: "test-area" };
  const area = (await prisma.locality.findFirst({ where })) ?? (await prisma.locality.create({ data: { ...where, name: "Test Area" } }));
  const contact = await prisma.contact.create({ data: { ...protectPhone(PHONE), name: "Ali Khan 0300 1234567", firstSource: "PORTAL_SELLER", dnc: !!opts.dnc, purgeAt: new Date(Date.now() + 86_400_000) } });
  made.contacts.push(contact.id);
  const ad = await prisma.masterListing.create({
    data: {
      platform: "olx",
      externalId: `test-${crypto.randomUUID()}`,
      url: "https://www.olx.com.pk/item/1",
      title: "5 marla house for sale",
      category: "house",
      purpose: "sale",
      priceRaw: "PKR 1.5 Crore",
      pricePkr: BigInt(15_000_000),
      sizeRaw: "5 Marla",
      sizeValue: 5,
      sizeUnit: "marla",
      sizeSqft: 1125,
      city: "Test City",
      locality: "Test Area",
      locationText: "Test Area, Test City",
      listedAt: new Date(),
      listedAtPrecision: "exact",
      scrapedAt: new Date(),
      contentHash: "test",
      bedrooms: 3,
      bathrooms: 2,
      description: "Brand new house near park. Call 0300-1234567 now.",
      amenities: [],
      imageUrls: [],
      sellerName: "Ali",
      contactId: contact.id,
      phoneHash: contact.phoneHash,
      regionId: region.id,
      localityId: area.id,
      sourceRowId: crypto.randomUUID(),
      sourceSchema: "olx",
    },
  });
  made.ads.push(ad.id);
  const staff = await insertUser({ kind: "STAFF" });
  const p = await prisma.prospectOutreach.create({ data: { masterListingId: ad.id, contactId: contact.id, selectedById: staff, status: opts.status ?? "INTERESTED" } });
  return { area, contact, ad, p, actor: { id: staff, name: "Admin", grants: ALL_GRANTS } };
}

async function clean() {
  await resetIdentity(); // listings first: they point at the ads
  await prisma.prospectOutreach.deleteMany({ where: { masterListingId: { in: made.ads } } });
  await prisma.masterListing.deleteMany({ where: { id: { in: made.ads } } });
  await prisma.contact.deleteMany({ where: { id: { in: made.contacts } } });
  made.contacts = [];
  made.ads = [];
}

beforeEach(resetIdentity);
afterEach(clean);
afterAll(() => prisma.$disconnect());

describe("a listing made from a seller's ad (DR-59)", () => {
  it("goes to review under an account made from the seller's number, once", async () => {
    const w = await world();
    const r = await makeProspectListing(w.actor, w.p.id);
    expect(r).toMatchObject({ title: "5 Marla house", photos: 0, newAccount: true, ai: true });

    const l = await prisma.listing.findUniqueOrThrow({ where: { id: r.listingId }, include: { customer: true } });
    // the facts come from the ad; the words, the type and what the ad doesn't say from the AI
    expect(l).toMatchObject({ status: "UNDER_REVIEW", source: "PROSPECT_CONVERTED", masterListingId: w.ad.id, category: "HOUSE", subType: "house", pricePkr: BigInt(15_000_000), localityId: w.area.id, bedrooms: 3, bathrooms: 2, isCorner: true });
    expect(l.description).toContain("A brand new house near the park.");
    expect(l.description).not.toMatch(/0300|Call/);
    expect(l.customer).toMatchObject({ kind: "OWNER", source: "ADMIN", status: "ACTIVE", phoneHash: w.contact.phoneHash, fullName: "Ali Khan", lastLoginAt: null });
    expect(l.customer.email).toMatch(/^seller\.[0-9a-f]{24}@phone\.leads\.invalid$/);
    expect(await prisma.userPermission.count({ where: { userId: l.customerId } })).toBeGreaterThan(0);

    expect(await prisma.prospectOutreach.findUnique({ where: { id: w.p.id } })).toMatchObject({ status: "CONVERTED", convertedUserId: l.customerId, convertedListingId: l.id });
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: w.contact.id } })).purgeAt).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "prospect.converted", entityId: l.id } })).toBe(1);

    await expect(makeProspectListing(w.actor, w.p.id)).rejects.toMatchObject({ message: "This seller's listing is already made." });
  });

  it("uses the seller's own account when they already have one", async () => {
    const w = await world();
    const own = await insertUser({ kind: "OWNER" });
    await prisma.user.update({ where: { id: own }, data: { phoneHash: w.contact.phoneHash } });
    const r = await makeProspectListing(w.actor, w.p.id);
    expect(r.newAccount).toBe(false);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: r.listingId } })).customerId).toBe(own);
  });

  it("refuses a seller who said no, asked us to stop, or hasn't had our invite yet", async () => {
    for (const [opts, message] of [
      [{ status: "DECLINED" }, "This seller said no."],
      [{ dnc: true }, "This seller asked us to stop messaging them."],
      [{ status: "SELECTED" }, "Our invite hasn't reached this seller yet."],
    ] as const) {
      const w = await world(opts);
      await expect(makeProspectListing(w.actor, w.p.id)).rejects.toMatchObject({ message });
      expect(await prisma.listing.count()).toBe(0);
      await clean();
    }
  });
});

describe("claiming the listing", () => {
  it("moves to the seller when they sign up and verify the same WhatsApp number", async () => {
    const w = await world();
    const r = await makeProspectListing(w.actor, w.p.id);
    const placeholder = (await prisma.listing.findUniqueOrThrow({ where: { id: r.listingId } })).customerId;
    const me = await prisma.user.findUniqueOrThrow({ where: { id: await insertUser({ kind: "OWNER" }) } });

    await startPhone(me, PHONE);
    await verifyPhone(me, sent.at(-1) ?? "");

    expect((await prisma.listing.findUniqueOrThrow({ where: { id: r.listingId } })).customerId).toBe(me.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).phoneHash).toBe(w.contact.phoneHash);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: placeholder } })).toMatchObject({ status: "DELETED", phoneHash: null, phoneEnc: null, email: `retired.${placeholder}@phone.leads.invalid` });
    expect((await prisma.prospectOutreach.findUniqueOrThrow({ where: { id: w.p.id } })).convertedUserId).toBe(me.id);
    expect(await prisma.auditLog.count({ where: { action: "user.claimed", entityId: placeholder } })).toBe(1);
  });

  it("is refused once someone has signed in to that account", async () => {
    const w = await world();
    const r = await makeProspectListing(w.actor, w.p.id);
    const placeholder = (await prisma.listing.findUniqueOrThrow({ where: { id: r.listingId } })).customerId;
    await prisma.user.update({ where: { id: placeholder }, data: { lastLoginAt: new Date() } });
    const me = await prisma.user.findUniqueOrThrow({ where: { id: await insertUser({ kind: "OWNER" }) } });
    await expect(startPhone(me, PHONE)).rejects.toMatchObject({ message: "This number is already on another account." });
  });
});
