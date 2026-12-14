// Demo listings for the buyer site, copied from ads our crawler already collected from OLX
// (master.listings): the only portal whose stored ads hold every field of the listing form plus photos.
// Nothing is invented: an ad with a missing field, under 5 photos or an impossible price is left out.
//
// The advertiser's name, phone and links are never copied. Every listing belongs to one demo account with
// an unallocated number, so a buyer who presses Call reaches nobody. Photos are kept on this machine only.
// Seeded listings are blocked (Listings > Status in the panel brings them back), and the price comparison
// is switched off because its history is generated too.
//
// Run: npm run db:seed:portal   (safe to run again: it only adds what is missing)
import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { z } from "zod";
import { defaultGrants, permissionRows } from "@/lib/access/modules";
import { encryptPhone, hashPhone } from "@/server/crypto/phone";
import { localStore } from "@/server/integrations/media/local";
import { DEFAULT_QUALITY, toSqft } from "@/server/modules/listings/rules";
import { listingSlug } from "@/server/modules/listings/service";
import { slugify } from "@/lib/slug";
import type { ListingCategory, SizeUnit } from "@/types/api";
import { demoText, stillReaches } from "./demo-text";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to load demo data in production.");
  process.exit(1);
}
const { PHONE_HASH_PEPPER: PEPPER, PHONE_ENC_KEY: KEY } = process.env;
if (!PEPPER || !KEY) {
  console.error("PHONE_HASH_PEPPER and PHONE_ENC_KEY must be set.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const MAX_PHOTOS = 10;
const PAUSE_MS = 250;
const MIN_SIDE = 300;
/** PKR per sq ft outside this is a typing mistake, a rent or a token price. */
const SANE = { min: 800, max: 400_000 };
const MIN_PRICE = 1_000_000;

const TYPE: Record<string, { category: ListingCategory; word: string }> = {
  house: { category: "HOUSE", word: "house" },
  flat: { category: "FLAT", word: "flat" },
  residential_plot: { category: "PLOT", word: "plot" },
  commercial_plot: { category: "PLOT", word: "commercial plot" },
  shop: { category: "COMMERCIAL", word: "shop" },
  office: { category: "COMMERCIAL", word: "office" },
  building: { category: "COMMERCIAL", word: "commercial building" },
};
const UNIT_TEXT: Record<SizeUnit, string> = { MARLA: "Marla", KANAL: "Kanal", SQFT: "sq ft", SQYD: "sq yd" };

const adSchema = z.object({
  detail: z.object({
    photos: z.array(z.object({ id: z.number(), orderIndex: z.number().nullish() })),
    location: z.array(z.object({ name: z.string(), level: z.number() })),
  }),
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function photo(id: number): Promise<Buffer | null> {
  const r = await fetch(`https://images.olx.com.pk/thumbnails/${id}-800x600.jpeg`, { headers: { "User-Agent": "property-site/1.0" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return null;
  // the portal's copies of tall phone photos are narrower than our upload rule allows
  const image = sharp(Buffer.from(await r.arrayBuffer())).rotate();
  const { width = 0, height = 0 } = await image.metadata().catch(() => ({ width: 0, height: 0 }));
  return Math.min(width, height) < MIN_SIDE ? null : image.jpeg({ quality: 82 }).toBuffer();
}

async function seller(): Promise<string> {
  const email = "portal-demo@buyer.fixture";
  const phone = "03998000900"; // 0399 is not allocated to anyone
  const data = {
    fullName: "Demo Seller",
    passwordHash: await bcrypt.hash("password1", 10),
    kind: "AGENCY" as const,
    status: "ACTIVE" as const,
    approvedAt: new Date(),
    emailVerifiedAt: new Date(),
    phoneHash: hashPhone(phone, PEPPER!),
    phoneEnc: encryptPhone(phone, KEY!),
    phoneVerifiedAt: new Date(),
  };
  const u = await prisma.user.upsert({ where: { email }, create: { email, ...data, permissions: { create: permissionRows(defaultGrants(data.kind)) } }, update: {} });
  await prisma.customerProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, displayName: "Demo Estate" }, update: {} });
  return u.id;
}

/** The area from the config tables, added (as the portal names it) when it isn't there yet. */
async function area(regionId: string, cityName: string, name: string, parentId: string | null): Promise<string> {
  const clean = name.replace(new RegExp(`\\s+${cityName}$`, "i"), "").trim();
  const slug = slugify(clean, "area");
  const found = await prisma.locality.findUnique({ where: { regionId_slug: { regionId, slug } }, select: { id: true } });
  if (found) return found.id;
  const kind = /^[A-I]-\d/.test(clean) ? "SECTOR" : /\b(road|chowk|pani|pari)\b/i.test(clean) ? "AREA" : "SOCIETY";
  return (await prisma.locality.create({ data: { regionId, name: clean, slug, kind, parentId, aliases: clean === name ? [] : [name] }, select: { id: true } })).id;
}

async function main() {
  const customerId = await seller();
  const regions = new Map((await prisma.region.findMany({ where: { active: true }, select: { id: true, name: true } })).map((r) => [r.name, r]));
  const have = new Set((await prisma.listing.findMany({ where: { customerId }, select: { masterListingId: true } })).map((l) => l.masterListingId));
  const ads = await prisma.masterListing.findMany({ where: { platform: "olx", purpose: "sale", latitude: { not: null }, longitude: { not: null }, category: { in: Object.keys(TYPE) } }, orderBy: { listedAt: "desc" } });

  const seen = new Set<string>();
  const skipped: Record<string, number> = {};
  const skip = (why: string) => void (skipped[why] = (skipped[why] ?? 0) + 1);
  let added = 0;

  for (const ad of ads) {
    const type = TYPE[ad.category]!;
    const size = Number(ad.sizeValue);
    const unit = ad.sizeUnit.toUpperCase() as SizeUnit;
    const price = Number(ad.pricePkr);
    const region = regions.get(ad.city);
    const description = demoText(ad.description ?? "");
    const perSqft = price / toSqft(size, unit);
    const key = [price, size, unit, ad.category, description.slice(0, 80)].join("|");

    if (!region || !UNIT_TEXT[unit]) { skip("city or unit we don't list"); continue; }
    if (price < MIN_PRICE || !(perSqft >= SANE.min && perSqft <= SANE.max)) { skip("price doesn't fit the size"); continue; }
    if (description.length < DEFAULT_QUALITY.minDescription) { skip("description too short"); continue; }
    if (stillReaches(description)) { skip("text names the advertiser"); continue; }
    if ((type.category === "HOUSE" || type.category === "FLAT") && !(ad.bedrooms && ad.bathrooms)) { skip("no beds or baths"); continue; }
    if (seen.has(key)) { skip("same ad twice"); continue; }
    seen.add(key);
    if (have.has(ad.id)) { skip("already here"); continue; }

    const source = await prisma.$queryRaw<{ raw: unknown }[]>`select raw from olx.listings where id = ${ad.sourceRowId}::uuid`;
    const raw = adSchema.safeParse(source[0]?.raw);
    const places = raw.success ? raw.data.detail.location.filter((l) => l.level >= 3).sort((a, b) => a.level - b.level) : [];
    const ids = raw.success ? raw.data.detail.photos.sort((a, b) => (a.orderIndex ?? 99) - (b.orderIndex ?? 99)).slice(0, MAX_PHOTOS).map((p) => p.id) : [];
    if (!places[0]) { skip("no area"); continue; }
    if (ids.length < DEFAULT_QUALITY.minPhotos) { skip("fewer than 5 photos"); continue; }

    const photos: Buffer[] = [];
    for (const id of ids) {
      const p = await photo(id);
      if (p) photos.push(p);
      await wait(PAUSE_MS);
    }
    if (photos.length < DEFAULT_QUALITY.minPhotos) { skip("photos no longer online"); continue; }

    const top = await area(region.id, region.name, places[0].name, null);
    const localityId = places[1] ? await area(region.id, region.name, places[1].name, top) : top;
    const shown = places[1]?.name ?? places[0].name;
    const title = `${size.toLocaleString("en-US")} ${UNIT_TEXT[unit]} ${type.word}`;
    const { id } = await prisma.listing.create({
      data: {
        customerId,
        source: "AGENCY_POSTED",
        masterListingId: ad.id,
        slug: listingSlug(title, shown),
        title,
        description,
        category: type.category,
        pricePkr: ad.pricePkr,
        sizeValue: ad.sizeValue,
        sizeUnit: unit,
        sizeSqft: new Prisma.Decimal(toSqft(size, unit)),
        regionId: region.id,
        localityId,
        addressText: places.slice(2).map((p) => p.name).reverse().join(", ") || null,
        lat: ad.latitude,
        lng: ad.longitude,
        bedrooms: ad.bedrooms,
        bathrooms: ad.bathrooms,
        amenities: [],
        // live only once its photos are stored
        status: "UNDER_REVIEW",
      },
      select: { id: true },
    });
    for (const [position, p] of photos.entries()) {
      const img = await localStore.putImage(p, `listings/${id}`);
      await prisma.listingImage.create({ data: { listingId: id, cloudinaryId: img.id, url: img.url, position } });
    }
    await prisma.listing.update({ where: { id }, data: { status: "APPROVED", publishedAt: ad.listedAt, statusEvents: { create: { status: "APPROVED" } } } });
    added++;
    console.log(`${added}. ${title}, ${shown} (${photos.length} photos)`);
  }

  if (added || have.size) {
    const { count } = await prisma.listing.updateMany({ where: { status: "APPROVED", blockedAt: null, customerId: { not: customerId }, masterListingId: null }, data: { blockedAt: new Date() } });
    await prisma.appSetting.upsert({ where: { key: "site.price_compare" }, create: { key: "site.price_compare", value: false }, update: { value: false } });
    console.log(`Blocked ${count} seeded listings, so only real ads are on the buyer site.`);
  }
  console.log(`Added ${added}. Left out:`, skipped);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
