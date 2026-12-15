// Accounts and listings for showing the product before there is real traffic: five people of each user
// type, and the most complete sale ads our crawler collected from OLX (master.listings), shared out
// between the owners, agents and agencies. Nothing about an ad is invented: an ad with a missing field,
// under 5 photos or an impossible price is left out, and the text keeps only the advertiser's own words
// about the property.
//
// Advertisers' names and phone numbers are not copied: the listings belong to the accounts below, whose
// numbers are in the unallocated 0399 range, so a buyer's call or WhatsApp reaches no stranger. Their
// emails are on the site's own domain, which receives no mail. All accounts share one password, printed
// once at the end. The super admin is never touched.
//
// Run: npx tsx --conditions=react-server prisma/seed/showcase.ts [--limit 120]
// Safe to run again: accounts are matched by email and ads already listed are skipped.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { Prisma, PrismaClient, type UserKind } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { z } from "zod";
import { defaultGrants, permissionRows } from "@/lib/access/modules";
import { slugify } from "@/lib/slug";
import { encryptPhone, hashPhone } from "@/server/crypto/phone";
import { DEFAULT_QUALITY, toSqft } from "@/server/modules/listings/rules";
import { listingSlug } from "@/server/modules/listings/service";
import type { ListingCategory, SizeUnit } from "@/types/api";
import { demoText, stillReaches } from "./demo-text";
import { seedStore } from "./target";

const { PHONE_HASH_PEPPER: PEPPER, PHONE_ENC_KEY: KEY, NEXT_PUBLIC_BUYER_URL } = process.env;
if (!PEPPER || !KEY) throw new Error("PHONE_HASH_PEPPER and PHONE_ENC_KEY must be set.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const limitAt = process.argv.indexOf("--limit");
const LIMIT = limitAt > 0 ? z.coerce.number().int().positive().parse(process.argv[limitAt + 1]) : 120;
const MAIL_DOMAIN = new URL(process.argv.includes("--domain") ? `https://${process.argv[process.argv.indexOf("--domain") + 1]}` : NEXT_PUBLIC_BUYER_URL ?? "https://leads-pk.vercel.app").hostname;
const MAX_PHOTOS = 8;
const MIN_SIDE = 300;
const SANE = { min: 800, max: 400_000 };
const MIN_PRICE = 1_000_000;

type Person = { kind: UserKind; name: string; phone: string; agency?: { name: string; address: string; hours: string }; city?: string; share?: number };

// share: how many of every 24 listings go to this person
const PEOPLE: Person[] = [
  { kind: "STAFF", name: "Ayesha Siddiqui", phone: "03991470213" },
  { kind: "STAFF", name: "Hamza Qureshi", phone: "03992581324" },
  { kind: "STAFF", name: "Bilal Ahmed", phone: "03993692435" },
  { kind: "STAFF", name: "Sana Javed", phone: "03994703546" },
  { kind: "STAFF", name: "Usman Tariq", phone: "03995814657" },
  { kind: "OWNER", name: "Fatima Noor", phone: "03996925768", city: "Islamabad", share: 1 },
  { kind: "OWNER", name: "Imran Khalid", phone: "03997036879", city: "Rawalpindi", share: 1 },
  { kind: "OWNER", name: "Zainab Hussain", phone: "03998147980", city: "Islamabad", share: 1 },
  { kind: "OWNER", name: "Ahmed Raza", phone: "03991258091", city: "Rawalpindi", share: 1 },
  { kind: "OWNER", name: "Saima Iqbal", phone: "03992369102", city: "Islamabad", share: 1 },
  { kind: "AGENT", name: "Kamran Shah", phone: "03993470213", share: 2 },
  { kind: "AGENT", name: "Nadia Aslam", phone: "03994581324", share: 1 },
  { kind: "AGENT", name: "Faisal Mehmood", phone: "03995692435", share: 2 },
  { kind: "AGENT", name: "Rabia Anwar", phone: "03996703546", share: 1 },
  { kind: "AGENT", name: "Omar Farooq", phone: "03997814657", share: 1 },
  { kind: "AGENCY", name: "Tariq Mahmood", phone: "03998925768", share: 3, agency: { name: "Margalla Crest Realty", address: "Office 14, Jinnah Avenue, Blue Area, Islamabad", hours: "Mon–Sat 10:00–19:00" } },
  { kind: "AGENCY", name: "Asad Ali", phone: "03991036879", share: 3, agency: { name: "Saddar Gate Properties", address: "Shop 7, Kashmir Road, Saddar, Rawalpindi", hours: "Mon–Sat 11:00–20:00" } },
  { kind: "AGENCY", name: "Shazia Butt", phone: "03992147980", share: 2, agency: { name: "Kohsar Home Advisors", address: "Plaza 3, F-10 Markaz, Islamabad", hours: "Mon–Sat 10:00–18:00" } },
  { kind: "AGENCY", name: "Waqas Haider", phone: "03993258091", share: 2, agency: { name: "Rawal Key Estates", address: "Office 2, Civic Centre, Bahria Town Phase 4, Rawalpindi", hours: "Daily 10:00–19:00" } },
  { kind: "AGENCY", name: "Mehwish Akram", phone: "03994369102", share: 2, agency: { name: "Greenline Property Partners", address: "Office 9, G-11 Markaz, Islamabad", hours: "Mon–Sat 10:00–19:00" } },
  { kind: "BUYER", name: "Ali Hassan", phone: "03995470213" },
  { kind: "BUYER", name: "Hira Shahid", phone: "03996581324" },
  { kind: "BUYER", name: "Junaid Akhtar", phone: "03997692435" },
  { kind: "BUYER", name: "Maryam Saeed", phone: "03998703546" },
  { kind: "BUYER", name: "Danish Malik", phone: "03999814657" },
];

const emailOf = (p: Person) => `${(p.agency?.name ?? p.name).toLowerCase().replace(/[^a-z]+/g, ".")}@${MAIL_DOMAIN}`;

async function account(p: Person, passwordHash: string, regions: Map<string, string>): Promise<string> {
  const email = emailOf(p);
  const now = new Date();
  const phone = { phoneHash: hashPhone(p.phone, PEPPER!), phoneEnc: encryptPhone(p.phone, KEY!), phoneVerifiedAt: now };
  const base = { fullName: p.name, kind: p.kind, source: "ADMIN" as const, status: "ACTIVE" as const, emailVerifiedAt: now, termsAcceptedAt: now, termsVersion: "2026-11", ...phone };
  const found = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (found) return found.id;
  if (p.kind === "BUYER") {
    const u = await prisma.user.create({ data: { email, passwordHash, ...base, buyer: { create: { name: p.name } } } });
    return u.id;
  }
  const officePhoneEnc = p.agency ? encryptPhone(p.phone, KEY!) : null;
  const u = await prisma.user.create({
    data: {
      email,
      passwordHash,
      ...base,
      approvedAt: p.kind === "AGENT" || p.kind === "AGENCY" ? now : null,
      permissions: { create: permissionRows(defaultGrants(p.kind)) },
      ...(p.kind === "STAFF"
        ? {}
        : {
            customer: {
              create: {
                displayName: p.agency?.name ?? p.name,
                contactPerson: p.agency ? p.name : null,
                officeAddress: p.agency?.address ?? null,
                officePhoneEnc,
                officeHours: p.agency?.hours ?? null,
                areas: [],
                propertyTypes: [],
                regionId: p.city ? regions.get(p.city) ?? null : null,
              },
            },
          }),
    },
  });
  return u.id;
}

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
const adSchema = z.object({ detail: z.object({ photos: z.array(z.object({ id: z.number(), orderIndex: z.number().nullish() })), location: z.array(z.object({ name: z.string(), level: z.number() })) }) });

async function photo(id: number): Promise<Buffer | null> {
  const r = await fetch(`https://images.olx.com.pk/thumbnails/${id}-800x600.jpeg`, { headers: { "User-Agent": "property-site/1.0" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return null;
  const image = sharp(Buffer.from(await r.arrayBuffer())).rotate();
  const { width = 0, height = 0 } = await image.metadata().catch(() => ({ width: 0, height: 0 }));
  return Math.min(width, height) < MIN_SIDE ? null : image.jpeg({ quality: 82 }).toBuffer();
}

async function area(regionId: string, cityName: string, name: string, parentId: string | null): Promise<string> {
  const clean = name.replace(new RegExp(`\\s+${cityName}$`, "i"), "").trim();
  const slug = slugify(clean, "area");
  const found = await prisma.locality.findUnique({ where: { regionId_slug: { regionId, slug } }, select: { id: true } });
  if (found) return found.id;
  const kind = /^[A-I]-\d/.test(clean) ? "SECTOR" : /\b(road|chowk|pani|pari)\b/i.test(clean) ? "AREA" : "SOCIETY";
  return (await prisma.locality.create({ data: { regionId, name: clean, slug, kind, parentId, aliases: clean === name ? [] : [name] }, select: { id: true } })).id;
}

/** Ads with the longest own text first, taking the types and cities in turn so no one type fills the site. */
function bestFirst<T extends { category: string; city: string; description: string | null }>(ads: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const ad of [...ads].sort((a, b) => (b.description?.length ?? 0) - (a.description?.length ?? 0))) {
    const k = `${TYPE[ad.category]!.category}|${ad.city}`;
    groups.set(k, [...(groups.get(k) ?? []), ad]);
  }
  const out: T[] = [];
  for (let i = 0; out.length < ads.length; i++) for (const g of groups.values()) if (g[i]) out.push(g[i]!);
  return out;
}

async function main() {
  const store = await seedStore();
  if (!store) throw new Error("The live database needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.");
  const regionRows = await prisma.region.findMany({ where: { active: true }, select: { id: true, name: true } });
  const regions = new Map(regionRows.map((r) => [r.name, r.id]));

  const password = randomBytes(9).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);
  const sellers: { id: string; kind: UserKind; city?: string; share: number }[] = [];
  for (const p of PEOPLE) {
    const id = await account(p, passwordHash, regions);
    if (p.share) sellers.push({ id, kind: p.kind, city: p.city, share: p.share });
  }
  const created = await prisma.user.count({ where: { email: { in: PEOPLE.map(emailOf) }, passwordHash } });
  console.log(`Accounts: ${PEOPLE.length} ready (${created} new).`);

  // the round a seller takes listings in: by share, so agencies list most and owners a few each
  const turns = sellers.flatMap((s) => Array.from({ length: s.share }, () => s));
  const sellerIds = sellers.map((s) => s.id);
  const have = new Set((await prisma.listing.findMany({ where: { customerId: { in: sellerIds }, masterListingId: { not: null } }, select: { masterListingId: true } })).map((l) => l.masterListingId));
  const found = await prisma.masterListing.findMany({ where: { platform: "olx", purpose: "sale", latitude: { not: null }, longitude: { not: null }, category: { in: Object.keys(TYPE) }, city: { in: [...regions.keys()] } } });
  const ads = bestFirst(found);

  const seen = new Set<string>();
  const skipped: Record<string, number> = {};
  const skip = (why: string) => void (skipped[why] = (skipped[why] ?? 0) + 1);
  let added = 0;
  let turn = have.size;

  for (const ad of ads) {
    if (have.size + added >= LIMIT) break;
    const type = TYPE[ad.category]!;
    const size = Number(ad.sizeValue);
    const unit = ad.sizeUnit.toUpperCase() as SizeUnit;
    const price = Number(ad.pricePkr);
    const regionId = regions.get(ad.city)!;
    const description = demoText(ad.description ?? "");
    const perSqft = price / toSqft(size, unit);
    const key = [price, size, unit, ad.category, description.slice(0, 80)].join("|");

    if (!UNIT_TEXT[unit]) { skip("unit we don't list"); continue; }
    if (price < MIN_PRICE || !(perSqft >= SANE.min && perSqft <= SANE.max)) { skip("price doesn't fit the size"); continue; }
    if (description.length < DEFAULT_QUALITY.minDescription) { skip("description too short"); continue; }
    if (stillReaches(description)) { skip("text names the advertiser"); continue; }
    if ((type.category === "HOUSE" || type.category === "FLAT") && !(ad.bedrooms && ad.bathrooms)) { skip("no beds or baths"); continue; }
    if (seen.has(key)) { skip("same ad twice"); continue; }
    seen.add(key);
    if (have.has(ad.id)) continue;

    const source = await prisma.$queryRaw<{ raw: unknown }[]>`select raw from olx.listings where id = ${ad.sourceRowId}::uuid`;
    const raw = adSchema.safeParse(source[0]?.raw);
    const places = raw.success ? raw.data.detail.location.filter((l) => l.level >= 3).sort((a, b) => a.level - b.level) : [];
    const ids = raw.success ? raw.data.detail.photos.sort((a, b) => (a.orderIndex ?? 99) - (b.orderIndex ?? 99)).slice(0, MAX_PHOTOS).map((p) => p.id) : [];
    if (!places[0]) { skip("no area"); continue; }
    if (ids.length < DEFAULT_QUALITY.minPhotos) { skip("fewer than 5 photos"); continue; }

    const photos = (await Promise.all(ids.map(photo))).filter((p): p is Buffer => !!p);
    if (photos.length < DEFAULT_QUALITY.minPhotos) { skip("photos no longer online"); continue; }

    // an owner lists in their own city; agents and agencies anywhere
    let seller = turns[turn % turns.length]!;
    for (let i = 0; seller.kind === "OWNER" && seller.city !== ad.city && i < turns.length; i++) seller = turns[(turn + i) % turns.length]!;
    if (seller.kind === "OWNER" && seller.city !== ad.city) seller = turns.find((s) => s.kind !== "OWNER")!;
    turn++;

    const top = await area(regionId, ad.city, places[0].name, null);
    const localityId = places[1] ? await area(regionId, ad.city, places[1].name, top) : top;
    const shown = places[1]?.name ?? places[0].name;
    const title = `${size.toLocaleString("en-US")} ${UNIT_TEXT[unit]} ${type.word}`;
    const { id } = await prisma.listing.create({
      data: {
        customerId: seller.id,
        source: seller.kind === "OWNER" ? "SELF_POSTED" : "AGENCY_POSTED",
        masterListingId: ad.id,
        slug: listingSlug(title, shown),
        title,
        description,
        category: type.category,
        pricePkr: ad.pricePkr,
        sizeValue: ad.sizeValue,
        sizeUnit: unit,
        sizeSqft: new Prisma.Decimal(toSqft(size, unit)),
        regionId,
        localityId,
        addressText: places.slice(2).map((p) => p.name).reverse().join(", ") || null,
        lat: ad.latitude,
        lng: ad.longitude,
        bedrooms: ad.bedrooms,
        bathrooms: ad.bathrooms,
        amenities: [],
        status: "UNDER_REVIEW", // live only once its photos are stored
      },
      select: { id: true },
    });
    const stored = await Promise.all(photos.map((p) => store.putImage(p, `listings/${id}`)));
    await prisma.listingImage.createMany({ data: stored.map((img, position) => ({ listingId: id, cloudinaryId: img.id, url: img.url, position })) });
    await prisma.listing.update({ where: { id }, data: { status: "APPROVED", publishedAt: ad.listedAt, statusEvents: { create: { status: "APPROVED" } } } });
    added++;
    console.log(`${have.size + added}. ${title}, ${shown} (${photos.length} photos)`);
  }

  // price history is too short to compare with yet
  await prisma.appSetting.upsert({ where: { key: "site.price_compare" }, create: { key: "site.price_compare", value: false }, update: { value: false } });
  console.log(`Listings: ${added} added, ${have.size} already there. Left out:`, skipped);
  if (created) console.log(`Password for the new accounts: ${password}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
