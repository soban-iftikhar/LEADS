// Demo pairs for Properties > Duplicates. Each starts from a real OLX ad that was live in December 2026
// (title, price, size, area and its photo gallery, up to 12) and adds a copy of it as another portal would
// carry it: other wording, a slightly different price, a missing map pin or another agent's number, and some
// of the same photos in another order.
// Copies link to the real ad, since that is the only place the property is listed.
//
// Scores and evidence are what the detector's trained default model (python-service/leads/dedup)
// gives each pair; all six land in the "ask a person" band (0 to 4 bits).
//
// It clears every open pair and the groups merged from the seeded sample ads, so the screen shows these six.
// No phone numbers are stored, so none of these ads can be picked for outreach.
// The detector replaces open pairs on its next run; run this again to bring them back.
//
// Run: npm run db:seed:duplicates
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to load demo data in production.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const MARLA = 225;
const img = (...ids: number[]) => ids.map((id) => `https://images.olx.com.pk/thumbnails/${id}-800x600.jpeg`);
const MAX_PHOTOS = 12;
/** The ad's gallery: OLX numbers one upload in sequence, so a range covers it. `skip` drops ids in the range that
 *  belong to another ad (checked by eye against the gallery). */
const gallery = (from: number, to: number, skip: number[] = []) =>
  img(...Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((id) => !skip.includes(id))).slice(0, MAX_PHOTOS);
/** A repost carries some of the same photos in another order. */
const repost = (photos: string[]) => [...photos.slice(2, 8), photos[0]!, photos[1]!].filter(Boolean);

type Side = {
  platform: "olx" | "ilaan" | "zameen" | "graana";
  externalId: string;
  title: string;
  price: number;
  sqft: number;
  sizeRaw: string;
  beds?: number;
  baths?: number;
  lat?: number;
  lng?: number;
  description: string;
  photos: string[];
};
type Demo = {
  key: string;
  url: string;
  category: string;
  city: string;
  locality: string;
  daysAgo: number;
  score: number;
  evidence: Record<string, number>;
  a: Side;
  b: Side;
};

const G11 = gallery(665494008, 665494022);
const G10 = gallery(664725584, 664725593);
const TC = gallery(665408266, 665408269);
const MPCHS = gallery(665176263, 665176287, [665176271, 665176273, 665176274, 665176275, 665176277]);
const E18 = gallery(660209314, 660209365, [660209333, 660209335, 660209336]);
const GHAURI = gallery(661603336, 661603346);
const DEMOS: Demo[] = [
  {
    key: "g11-office", url: "https://www.olx.com.pk/item/g-11-markaz-429-square-feet-office-available-for-sale-iid-1122604684",
    category: "office", city: "Islamabad", locality: "G-11 Markaz", daysAgo: 1,
    score: 1.87, evidence: { price: 1.75, size: 1.47, geo: -1.7, ident: 5.83 },
    a: { platform: "olx", externalId: "1122604684", title: "G-11 Markaz 429 Square Feet Office Available For Sale", price: 14_000_000, sqft: 429, sizeRaw: "429 Square Feet", lat: 33.668, lng: 72.9985,
      description: "Third-floor office facing Margalla, 11x39. Rented at about 60k a month, utilities connected, car parking available.", photos: G11 },
    b: { platform: "ilaan", externalId: "demo-g11-office", title: "429 Sq. Ft. Office for Sale in G-11 Markaz, Islamabad", price: 13_800_000, sqft: 429, sizeRaw: "429 Sq. Ft.", lat: 33.6712, lng: 72.9982,
      description: "Margalla-facing office in G-11 Markaz, currently on rent. Parking and all utilities.", photos: repost(G11) },
  },
  {
    key: "g10-office", url: "https://www.olx.com.pk/item/corner-office-for-sale-at-g-10-markaz-iid-1122479203",
    category: "office", city: "Islamabad", locality: "G-10 Markaz", daysAgo: 5,
    score: 1.41, evidence: { phone: -1.4, price: -0.97, size: 1.47, geo: 1.96, ident: 5.83 },
    a: { platform: "olx", externalId: "1122479203", title: "Corner Office For Sale At G-10 Markaz", price: 27_000_000, sqft: 1000, sizeRaw: "1,000 Square Feet", lat: 33.6765, lng: 73.0145,
      description: "Corner office on the main service road, open on two sides. Rental value 155,000. Clear title, registry available.", photos: G10 },
    b: { platform: "zameen", externalId: "demo-g10-office", title: "1,000 Square Feet Office for Sale in G-10 Markaz", price: 25_500_000, sqft: 1000, sizeRaw: "1,000 Sq. Ft.", lat: 33.6775, lng: 73.0148,
      description: "Corner office in G-10 Markaz with a double-side view, rented. Registry transfer.", photos: repost(G10) },
  },
  {
    key: "tc-flat", url: "https://www.olx.com.pk/item/ideal-flat-for-sale-in-transformer-chowk-iid-1122590368",
    category: "flat", city: "Rawalpindi", locality: "Transformer Chowk", daysAgo: 2,
    score: 2.21, evidence: { price: -0.97, size: 1.47, geo: 4.64, beds: 1.09, baths: 1.47 },
    a: { platform: "olx", externalId: "1122590368", title: "Ideal Flat For Sale In Transformer Chowk", price: 4_000_000, sqft: 2 * MARLA, sizeRaw: "2 Marla", beds: 2, baths: 1, lat: 33.6155, lng: 73.07,
      description: "First-floor flat, 2 bedrooms, 1 bathroom, near Transformer Chowk.", photos: TC },
    b: { platform: "ilaan", externalId: "demo-tc-flat", title: "2 Bed Flat for Sale in Transformer Chowk, Rawalpindi", price: 3_600_000, sqft: 2 * MARLA, sizeRaw: "2 Marla", beds: 2, baths: 1, lat: 33.6158, lng: 73.0702,
      description: "2 bed flat on the first floor, Transformer Chowk. Demand 36 lac.", photos: repost(TC) },
  },
  {
    key: "mpchs-house", url: "https://www.olx.com.pk/item/main-double-road-house-in-mpchs-block-e-for-sale-iid-1122511651",
    category: "house", city: "Islamabad", locality: "MPCHS - Block E", daysAgo: 4,
    score: 2.0, evidence: { phone: -1.4, price: -0.97, size: 1.47, beds: 1.09, baths: 1.47, ident: 5.83 },
    a: { platform: "olx", externalId: "1122511651", title: "Main double road House In MPCHS - Block E For sale", price: 47_500_000, sqft: 1800, sizeRaw: "1,800 Square Feet", beds: 4, baths: 4, lat: 33.685, lng: 72.815,
      description: "30x60 house with a double-height lobby on the main double road of Block E, near the Block E markaz.", photos: MPCHS },
    b: { platform: "zameen", externalId: "demo-mpchs-house", title: "8 Marla House for Sale in MPCHS Block E, B-17", price: 45_000_000, sqft: 1800, sizeRaw: "8 Marla", beds: 4, baths: 4,
      description: "30x60 house on the main double road, Block E, B-17. Demand 4.50 crore.", photos: repost(MPCHS) },
  },
  {
    key: "e18-plot", url: "https://www.olx.com.pk/item/9-marla-in-block-e-residential-plot-available-for-sale-in-gulshan-e-sehat-e-18-islamabad-iid-1121730523",
    category: "residential_plot", city: "Islamabad", locality: "Gulshan-e-Sehat", daysAgo: 1,
    score: 3.57, evidence: { price: 1.75, size: 1.47, ident: 5.83 },
    a: { platform: "olx", externalId: "1121730523", title: "9 Marla (Block E) Residential Plot Available For Sale In Gulshan e Sehat E-18 Islamabad", price: 7_800_000, sqft: 9 * MARLA, sizeRaw: "9 Marla", lat: 33.7055, lng: 72.864,
      description: "Possession plot ready for construction, near masjid and markaz. Electricity, water and gas available, close to the motorway interchange.", photos: E18 },
    b: { platform: "ilaan", externalId: "demo-e18-plot", title: "9 Marla Plot for Sale in Gulshan-e-Sehat, E-18 Islamabad", price: 7_500_000, sqft: 9 * MARLA, sizeRaw: "9 Marla",
      description: "9 marla possession plot in Block E, Gulshan-e-Sehat. All utilities available.", photos: repost(E18) },
  },
  {
    key: "ghauri-house", url: "https://www.olx.com.pk/item/4-5-marla-single-story-house-for-sale-03176553388-iid-1121962889",
    category: "house", city: "Islamabad", locality: "Ghauri Town Phase 5A", daysAgo: 7,
    score: 2.83, evidence: { phone: 4.0, price: 1.75, size: 1.47, beds: 1.09 },
    a: { platform: "olx", externalId: "1121962889", title: "4.5 marla single story house for sale", price: 11_400_000, sqft: 4.5 * MARLA, sizeRaw: "4.5 Marla", beds: 2, baths: 3, lat: 33.614, lng: 73.139,
      description: "Single storey house in good condition, water supply and electricity meter.", photos: GHAURI },
    b: { platform: "zameen", externalId: "demo-ghauri-house", title: "4.5 Marla Single Storey House for Sale in Ghauri Town Phase 5A", price: 11_000_000, sqft: 4.5 * MARLA, sizeRaw: "4.5 Marla", beds: 2,
      description: "Single storey house, 2 bedrooms, good condition. Ghauri Town Phase 5A.", photos: repost(GHAURI) },
  },
];

function row(d: Demo, s: Side, listedAt: Date): Prisma.MasterListingUncheckedCreateInput {
  return {
    platform: s.platform, externalId: s.externalId, url: d.url, title: s.title, category: d.category, purpose: "sale",
    priceRaw: `PKR ${s.price.toLocaleString("en-PK")}`, pricePkr: BigInt(s.price),
    sizeRaw: s.sizeRaw, sizeValue: new Prisma.Decimal(s.sqft), sizeUnit: "sqft", sizeSqft: new Prisma.Decimal(s.sqft),
    city: d.city, locality: d.locality, locationText: `${d.locality}, ${d.city}`,
    listedAt, listedAtPrecision: "estimated", scrapedAt: new Date(), contentHash: `demo-${d.key}-${s.platform}`, // "demo-" marks the rows this script owns
    bedrooms: s.beds ?? null, bathrooms: s.baths ?? null, description: s.description, amenities: [],
    latitude: s.lat == null ? null : new Prisma.Decimal(s.lat), longitude: s.lng == null ? null : new Prisma.Decimal(s.lng),
    imageUrls: s.photos, phoneHash: null, contactId: null, status: "active",
    sourceRowId: randomUUID(), sourceSchema: s.platform,
  };
}

async function main() {
  const cleared = await prisma.duplicatePair.deleteMany({ where: { status: "PENDING" } });
  // groups the detector merged on its own come from the seeded sample ads; the demo shows only these pairs
  await prisma.masterListing.updateMany({ where: { clusterId: { not: null } }, data: { clusterId: null } });
  await prisma.listingCluster.deleteMany({});
  for (const d of DEMOS) {
    const listedAt = new Date(Date.now() - d.daysAgo * 86_400_000);
    const ids: string[] = [];
    for (const s of [d.a, d.b]) {
      const data = row(d, s, listedAt);
      const { id } = await prisma.masterListing.upsert({
        where: { platform_externalId: { platform: s.platform, externalId: s.externalId } },
        create: data,
        update: { ...data, sourceRowId: undefined },
        select: { id: true },
      });
      ids.push(id);
    }
    const [listingAId, listingBId] = ids as [string, string];
    await prisma.duplicatePair.deleteMany({ where: { OR: [{ listingAId, listingBId }, { listingAId: listingBId, listingBId: listingAId }] } });
    await prisma.duplicatePair.create({
      data: { listingAId, listingBId, score: new Prisma.Decimal(d.score), evidence: d.evidence, status: "PENDING", modelVersion: "fs-em-v1" },
    });
  }
  console.log(`Cleared ${cleared.count} open pairs, added ${DEMOS.length} demo pairs.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
