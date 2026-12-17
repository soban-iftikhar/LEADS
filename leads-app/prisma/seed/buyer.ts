// Buyer-site development data: live listings of every group and type in both cities, with map
// positions, photos, papers, amenities and 60 days of area prices, plus the site's contact and
// social settings. Dev fixtures only; app code never holds listing data.
//
// Run: npm run db:seed:buyer  (after `python scripts/seed_config.py`; re-running replaces it all)
import "dotenv/config";
import sharp from "sharp";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { defaultGrants, permissionRows } from "@/lib/access/modules";
import { encryptPhone, hashPhone } from "@/server/crypto/phone";
import { mediaStore } from "@/server/integrations/media";
import { toSqft } from "@/server/modules/listings/rules";
import type { SizeUnit } from "@/types/api";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}
const { PHONE_HASH_PEPPER: PEPPER, PHONE_ENC_KEY: KEY } = process.env;
if (!PEPPER || !KEY) {
  console.error("PHONE_HASH_PEPPER and PHONE_ENC_KEY must be set.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const DAY = 86_400_000;

/** Unallocated 0399 numbers: a seeded seller can never be a real person. */
const fakePhone = (n: number) => `0399${String(8_000_000 + n).padStart(7, "0")}`;

/** Approximate centres, so the map and the nearby search work in development. */
const COORDS: Record<string, [number, number]> = {
  "b-17": [33.6895, 72.8352],
  dha: [33.5349, 73.1602],
  "dha-phase-2": [33.5312, 73.1578],
  "e-11": [33.6985, 72.9772],
  "f-11": [33.684, 72.9903],
  "f-11-1": [33.6862, 72.9831],
  "g-11": [33.6689, 72.9994],
  "g-13": [33.6518, 72.9653],
  "g-13-1": [33.6561, 72.9582],
  "g-13-2": [33.6523, 72.9662],
  "g-13-3": [33.6478, 72.9571],
  "g-13-4": [33.6459, 72.9683],
  "g-14": [33.6391, 72.9512],
  "g-14-4": [33.6362, 72.9551],
  "i-8": [33.6682, 73.0754],
  "adiala-road": [33.5462, 73.0201],
  "bahria-town": [33.5203, 73.1002],
  "bahria-town-phase-7": [33.5301, 73.0982],
  "bahria-town-phase-8": [33.4932, 73.0903],
  "chaklala-scheme-3": [33.5871, 73.0803],
  gulraiz: [33.5532, 73.1201],
  saddar: [33.5973, 73.0472],
  "satellite-town": [33.6331, 73.0722],
};

const SELLERS = [
  { email: "alnoor@buyer.fixture", name: "Imran Siddiqui", display: "Al-Noor Estate", kind: "AGENCY" as const },
  { email: "capital@buyer.fixture", name: "Rashid Mehmood", display: "Capital Realtors", kind: "AGENCY" as const },
  { email: "asma@buyer.fixture", name: "Asma Rauf", display: "Asma Rauf", kind: "OWNER" as const },
  { email: "twincity@buyer.fixture", name: "Naveed Akhtar", display: "Twin City Estates", kind: "AGENCY" as const },
  { email: "khalid@buyer.fixture", name: "Khalid Mehmood", display: "Khalid Mehmood", kind: "OWNER" as const },
];

type Spec = {
  kind: string;
  area: string;
  size: number;
  unit: SizeUnit;
  price: number;
  beds?: number;
  baths?: number;
  seller: number;
  street?: string;
  built?: number;
  storeys?: number;
  floor?: number;
  floors?: number;
  furnishing?: "FURNISHED" | "SEMI" | "UNFURNISHED";
  approved?: "CDA" | "RDA" | "NOC";
  possession?: boolean;
  inst?: boolean;
  corner?: boolean;
  park?: boolean;
  boulevard?: boolean;
  papers?: "REGISTRY" | "TRANSFER_LETTER" | "ALLOTMENT_LETTER" | null;
  amenities?: string[];
};

const HOME = ["Sui gas connected", "IESCO meter", "CDA water supply", "Drawing room", "TV lounge", "Servant quarter", "Car porch for 2", "Near masjid", "Near school", "Near market"];
const FLAT = ["Sui gas connected", "IESCO meter", "Lift", "Parking", "Backup generator", "Near market", "Near park"];
const PLOT = ["Electricity in street", "Gas line in street", "Near masjid", "Near park"];
const SHOP = ["IESCO meter", "Parking", "Backup generator", "Near market"];

/** The form's type behind each finer one used here. */
const typeOf = (kind: string): { value: "HOUSE" | "FLAT" | "PLOT" | "COMMERCIAL"; group: "residential" | "commercial" | "land"; label: string } => {
  const label = kind.replace(/-/g, " ");
  if (/plot|land/.test(kind)) return { value: "PLOT", group: "land", label };
  if (["shop", "office", "warehouse", "building"].includes(kind)) return { value: "COMMERCIAL", group: "commercial", label };
  return { value: ["apartment", "penthouse"].includes(kind) ? "FLAT" : "HOUSE", group: "residential", label };
};

const LISTINGS: Spec[] = [
  // Islamabad, residential
  { kind: "house", area: "g-13-2", size: 10, unit: "MARLA", price: 31_000_000, beds: 5, baths: 6, seller: 0, street: "Street 41", built: 2019, storeys: 2, approved: "CDA", possession: true, corner: true, papers: "REGISTRY", furnishing: "UNFURNISHED", amenities: HOME },
  { kind: "house", area: "f-11-1", size: 1, unit: "KANAL", price: 135_000_000, beds: 6, baths: 7, seller: 1, street: "Street 9", built: 2016, storeys: 2, approved: "CDA", possession: true, park: true, papers: "REGISTRY", furnishing: "SEMI", amenities: [...HOME, "Basement", "Lawn"] },
  { kind: "house", area: "g-13-1", size: 7, unit: "MARLA", price: 20_500_000, beds: 4, baths: 4, seller: 2, street: "Street 72", built: 2021, storeys: 2, approved: "CDA", possession: true, papers: "REGISTRY", amenities: HOME.slice(0, 6) },
  { kind: "house", area: "g-14-4", size: 8, unit: "MARLA", price: 25_000_000, beds: 5, baths: 5, seller: 4, street: "Street 18", built: 2020, storeys: 2, approved: "CDA", possession: true, corner: true, papers: "TRANSFER_LETTER", amenities: HOME },
  { kind: "house", area: "i-8", size: 12, unit: "MARLA", price: 52_000_000, beds: 5, baths: 5, seller: 3, street: "Street 110", built: 2015, storeys: 2, approved: "CDA", possession: true, corner: true, park: true, papers: "REGISTRY", amenities: HOME },
  { kind: "house", area: "dha-phase-2", size: 1, unit: "KANAL", price: 98_000_000, beds: 6, baths: 6, seller: 1, street: "Street 3, Sector A", built: 2022, storeys: 2, approved: "NOC", possession: true, papers: "TRANSFER_LETTER", furnishing: "SEMI", amenities: [...HOME, "Basement", "Lawn"] },
  { kind: "villa", area: "dha-phase-2", size: 1, unit: "KANAL", price: 145_000_000, beds: 5, baths: 6, seller: 0, street: "Street 12, Sector F", built: 2023, storeys: 2, approved: "NOC", possession: true, boulevard: true, papers: "TRANSFER_LETTER", furnishing: "FURNISHED", amenities: [...HOME, "Swimming pool", "Home theatre"] },
  { kind: "apartment", area: "e-11", size: 1650, unit: "SQFT", price: 26_500_000, beds: 3, baths: 3, seller: 0, street: "Tower B", built: 2019, floor: 6, floors: 12, approved: "CDA", possession: true, papers: "REGISTRY", furnishing: "SEMI", amenities: [...FLAT, "Gym"] },
  { kind: "apartment", area: "b-17", size: 950, unit: "SQFT", price: 9_500_000, beds: 2, baths: 2, seller: 4, street: "Multi Gardens, Block A", built: 2022, floor: 3, floors: 8, approved: "NOC", possession: true, inst: true, papers: "ALLOTMENT_LETTER", amenities: FLAT },
  { kind: "penthouse", area: "e-11", size: 3200, unit: "SQFT", price: 72_000_000, beds: 4, baths: 5, seller: 1, street: "Tower A", built: 2021, floor: 14, floors: 14, approved: "CDA", possession: true, papers: "REGISTRY", furnishing: "FURNISHED", amenities: [...FLAT, "Roof terrace", "Gym"] },
  { kind: "upper-portion", area: "g-11", size: 10, unit: "MARLA", price: 18_000_000, beds: 3, baths: 3, seller: 2, street: "Street 27", built: 2014, storeys: 1, approved: "CDA", possession: true, papers: "REGISTRY", amenities: HOME.slice(0, 5) },
  { kind: "lower-portion", area: "g-13-4", size: 8, unit: "MARLA", price: 14_500_000, beds: 3, baths: 3, seller: 3, street: "Street 8", built: 2017, storeys: 1, approved: "CDA", possession: true, papers: "REGISTRY", amenities: HOME.slice(0, 6) },
  { kind: "farm-house", area: "b-17", size: 8, unit: "KANAL", price: 210_000_000, beds: 6, baths: 7, seller: 0, street: "Farm 14", built: 2018, storeys: 2, approved: "NOC", possession: true, papers: "REGISTRY", furnishing: "FURNISHED", amenities: ["Lawn", "Fruit garden", "Boundary wall", "Bore", "Electricity", "Servant quarter"] },
  { kind: "house", area: "g-13-3", size: 5, unit: "MARLA", price: 14_800_000, beds: 3, baths: 4, seller: 4, street: "Street 54", built: 2023, storeys: 2, approved: "CDA", possession: true, inst: true, papers: "REGISTRY", amenities: HOME.slice(0, 5) },
  // Islamabad, land
  { kind: "residential-plot", area: "b-17", size: 10, unit: "MARLA", price: 21_000_000, seller: 2, street: "Block C, Street 23", approved: "NOC", possession: true, inst: true, papers: "ALLOTMENT_LETTER", amenities: PLOT },
  { kind: "residential-plot", area: "g-14-4", size: 1, unit: "KANAL", price: 62_000_000, seller: 1, street: "Street 5", approved: "CDA", possession: true, park: true, papers: "TRANSFER_LETTER", amenities: PLOT },
  { kind: "residential-plot", area: "dha-phase-2", size: 10, unit: "MARLA", price: 24_500_000, seller: 3, street: "Sector J, Street 7", approved: "NOC", possession: true, corner: true, papers: "TRANSFER_LETTER", amenities: PLOT },
  { kind: "commercial-plot", area: "g-11", size: 4, unit: "MARLA", price: 95_000_000, seller: 0, street: "Markaz", approved: "CDA", possession: true, boulevard: true, papers: "TRANSFER_LETTER", amenities: ["Electricity in street", "Near market"] },
  { kind: "plot-file", area: "b-17", size: 7, unit: "MARLA", price: 6_500_000, seller: 4, street: "Block F", approved: "NOC", possession: false, inst: true, papers: null, amenities: [] },
  { kind: "agricultural-land", area: "b-17", size: 16, unit: "KANAL", price: 48_000_000, seller: 3, street: "Near Fateh Jang Road", possession: true, papers: "REGISTRY", amenities: ["Bore", "Electricity in street"] },
  // Islamabad, commercial
  { kind: "shop", area: "g-11", size: 420, unit: "SQFT", price: 38_000_000, baths: 1, seller: 1, street: "Markaz, Plaza 3", built: 2012, floor: 0, floors: 5, approved: "CDA", possession: true, papers: "REGISTRY", amenities: SHOP },
  { kind: "office", area: "f-11", size: 1800, unit: "SQFT", price: 54_000_000, baths: 2, seller: 0, street: "Markaz, Silver Square", built: 2017, floor: 4, floors: 9, approved: "CDA", possession: true, papers: "REGISTRY", furnishing: "FURNISHED", amenities: [...SHOP, "Lift"] },
  { kind: "building", area: "i-8", size: 8, unit: "MARLA", price: 320_000_000, baths: 8, seller: 1, street: "Markaz", built: 2015, storeys: 5, approved: "CDA", possession: true, corner: true, papers: "REGISTRY", amenities: [...SHOP, "Lift"] },
  { kind: "warehouse", area: "i-8", size: 1, unit: "KANAL", price: 85_000_000, baths: 2, seller: 3, street: "Industrial Area, Street 4", built: 2010, storeys: 1, approved: "CDA", possession: true, papers: "REGISTRY", amenities: ["IESCO meter", "Three-phase electricity", "Loading bay"] },
  // Rawalpindi, residential
  { kind: "house", area: "bahria-town-phase-8", size: 5, unit: "MARLA", price: 19_000_000, beds: 3, baths: 4, seller: 2, street: "Usman Block, Street 12", built: 2021, storeys: 2, approved: "RDA", possession: true, papers: "TRANSFER_LETTER", amenities: HOME.slice(0, 6) },
  { kind: "villa", area: "bahria-town-phase-7", size: 10, unit: "MARLA", price: 42_000_000, beds: 5, baths: 6, seller: 3, street: "Street 4", built: 2020, storeys: 2, approved: "RDA", possession: true, corner: true, papers: "TRANSFER_LETTER", furnishing: "SEMI", amenities: HOME },
  { kind: "house", area: "gulraiz", size: 7, unit: "MARLA", price: 16_000_000, beds: 4, baths: 4, seller: 4, street: "Phase 2, Street 7", built: 2016, storeys: 2, approved: "RDA", possession: true, inst: true, papers: "REGISTRY", amenities: HOME.slice(0, 5) },
  { kind: "house", area: "satellite-town", size: 10, unit: "MARLA", price: 36_000_000, beds: 5, baths: 5, seller: 1, street: "D Block, Street 2", built: 2005, storeys: 2, approved: "RDA", possession: true, park: true, papers: "REGISTRY", amenities: HOME },
  { kind: "house", area: "chaklala-scheme-3", size: 1, unit: "KANAL", price: 75_000_000, beds: 6, baths: 6, seller: 0, street: "Street 15", built: 2018, storeys: 2, approved: "RDA", possession: true, papers: "REGISTRY", amenities: [...HOME, "Lawn"] },
  { kind: "apartment", area: "bahria-town-phase-8", size: 1100, unit: "SQFT", price: 13_500_000, beds: 2, baths: 2, seller: 3, street: "Civic Centre, Tower 2", built: 2020, floor: 5, floors: 10, approved: "RDA", possession: true, inst: true, papers: "ALLOTMENT_LETTER", amenities: FLAT },
  { kind: "upper-portion", area: "satellite-town", size: 8, unit: "MARLA", price: 11_000_000, beds: 2, baths: 2, seller: 2, street: "B Block", built: 2012, storeys: 1, approved: "RDA", possession: true, papers: "REGISTRY", amenities: HOME.slice(0, 4) },
  { kind: "lower-portion", area: "gulraiz", size: 10, unit: "MARLA", price: 13_000_000, beds: 3, baths: 3, seller: 4, street: "Phase 3", built: 2015, storeys: 1, approved: "RDA", possession: true, papers: "REGISTRY", amenities: HOME.slice(0, 5) },
  // Rawalpindi, land
  { kind: "residential-plot", area: "bahria-town-phase-8", size: 10, unit: "MARLA", price: 18_500_000, seller: 1, street: "Overseas Block", approved: "RDA", possession: true, corner: true, papers: "TRANSFER_LETTER", amenities: PLOT },
  { kind: "residential-plot", area: "adiala-road", size: 5, unit: "MARLA", price: 3_400_000, seller: 4, street: "Model Town Humak", possession: true, inst: true, papers: "REGISTRY", amenities: PLOT.slice(0, 2) },
  { kind: "commercial-plot", area: "bahria-town-phase-7", size: 8, unit: "MARLA", price: 88_000_000, seller: 0, street: "Spring North", approved: "RDA", possession: true, boulevard: true, papers: "TRANSFER_LETTER", amenities: ["Electricity in street", "Near market"] },
  { kind: "agricultural-land", area: "adiala-road", size: 40, unit: "KANAL", price: 60_000_000, seller: 2, street: "Near Dhamyal", possession: true, papers: "REGISTRY", amenities: ["Bore"] },
  { kind: "plot-file", area: "bahria-town", size: 10, unit: "MARLA", price: 7_800_000, seller: 3, street: "Phase 9 file", possession: false, inst: true, papers: null, amenities: [] },
  // Rawalpindi, commercial
  { kind: "office", area: "saddar", size: 2400, unit: "SQFT", price: 75_000_000, baths: 2, seller: 1, street: "Bank Road, Mall Plaza", built: 2011, floor: 2, floors: 6, approved: "RDA", possession: true, papers: "REGISTRY", furnishing: "FURNISHED", amenities: [...SHOP, "Lift"] },
  { kind: "shop", area: "saddar", size: 300, unit: "SQFT", price: 28_000_000, baths: 1, seller: 4, street: "Kashmir Road", built: 2008, floor: 0, floors: 3, approved: "RDA", possession: true, papers: "REGISTRY", amenities: SHOP },
  { kind: "shop", area: "bahria-town-phase-7", size: 450, unit: "SQFT", price: 33_000_000, baths: 1, seller: 3, street: "Civic Centre", built: 2019, floor: 0, floors: 4, approved: "RDA", possession: true, inst: true, papers: "TRANSFER_LETTER", amenities: SHOP },
  { kind: "warehouse", area: "chaklala-scheme-3", size: 2, unit: "KANAL", price: 120_000_000, baths: 2, seller: 0, street: "Airport Road", built: 2014, storeys: 1, approved: "RDA", possession: true, papers: "REGISTRY", amenities: ["Three-phase electricity", "Loading bay", "Bore"] },
];

const DESCRIPTION: Record<string, string> = {
  residential:
    "Well-kept home on a quiet street, a short walk from the markaz, the masjid and the sector park. Bright rooms with cross ventilation, a modern kitchen, and tiled floors throughout.",
  land: "Level plot in a developed block with the road carpeted and the electricity and gas lines in the street. Good for building now or holding.",
  commercial:
    "Commercial unit in a busy market with steady footfall and parking in front. Suitable for a showroom, clinic or office.",
};

const TONES = [
  ["#E8E6DF", "#C9C4B5"],
  ["#DCE3E6", "#B9C3C7"],
  ["#E9E2D6", "#CDBFA6"],
  ["#E3E6DC", "#C3C9B8"],
];

/** A calm placeholder photo: a flat drawing of the property type, no text. */
async function photo(kind: string, seed: number): Promise<Buffer> {
  const [bg, fg] = TONES[seed % TONES.length]!;
  const shapes: Record<string, string> = {
    land: `<rect x="0" y="560" width="1200" height="340" fill="${fg}"/><path d="M180 760 L420 600 L980 600 L1060 760 Z" fill="#F4F2EC" stroke="#8E8A7E" stroke-width="6" stroke-dasharray="22 16"/>`,
    tall: `<rect x="0" y="720" width="1200" height="180" fill="${fg}"/><rect x="420" y="160" width="360" height="560" fill="#F4F2EC" stroke="#8E8A7E" stroke-width="5"/>${Array.from({ length: 6 }, (_, r) => `<rect x="460" y="${200 + r * 85}" width="110" height="50" fill="${fg}"/><rect x="630" y="${200 + r * 85}" width="110" height="50" fill="${fg}"/>`).join("")}`,
    shop: `<rect x="0" y="720" width="1200" height="180" fill="${fg}"/><rect x="300" y="300" width="600" height="420" fill="#F4F2EC" stroke="#8E8A7E" stroke-width="5"/><rect x="300" y="300" width="600" height="80" fill="#2C2B27"/><rect x="360" y="440" width="480" height="280" fill="${fg}"/>`,
    house: `<rect x="0" y="700" width="1200" height="200" fill="${fg}"/><path d="M300 420 L600 240 L900 420 Z" fill="#2C2B27"/><rect x="340" y="420" width="520" height="280" fill="#F4F2EC" stroke="#8E8A7E" stroke-width="5"/><rect x="400" y="480" width="120" height="90" fill="${fg}"/><rect x="680" y="480" width="120" height="90" fill="${fg}"/><rect x="560" y="560" width="80" height="140" fill="#6B675C"/>`,
  };
  const k = typeOf(kind);
  const shape = k.group === "land" ? "land" : ["apartment", "penthouse", "office", "building"].includes(kind) ? "tall" : ["shop", "warehouse"].includes(kind) ? "shop" : "house";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="${bg}"/><circle cx="${980 - (seed % 5) * 60}" cy="160" r="54" fill="#F2C230" opacity=".85"/>${shapes[shape]}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 78 }).toBuffer();
}

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

async function seller(i: number) {
  const s = SELLERS[i]!;
  const passwordHash = await bcrypt.hash("password1", 10);
  const phone = fakePhone(i + 1);
  const data = {
    fullName: s.name,
    passwordHash,
    kind: s.kind,
    status: "ACTIVE" as const,
    approvedAt: s.kind === "AGENCY" ? new Date() : null,
    emailVerifiedAt: new Date(),
    phoneHash: hashPhone(phone, PEPPER!),
    phoneEnc: encryptPhone(phone, KEY!),
    phoneVerifiedAt: new Date(),
  };
  const user = await prisma.user.upsert({ where: { email: s.email }, create: { email: s.email, ...data, permissions: { create: permissionRows(defaultGrants(s.kind)) } }, update: data });
  await prisma.customerProfile.upsert({
    where: { userId: user.id },
    create: { userId: user.id, displayName: s.display },
    update: { displayName: s.display },
  });
  return user.id;
}

async function main() {
  // coordinates for the areas we seed into
  for (const [slug, [lat, lng]] of Object.entries(COORDS)) {
    await prisma.locality.updateMany({ where: { slug, lat: null }, data: { lat: new Prisma.Decimal(lat), lng: new Prisma.Decimal(lng) } });
  }

  const sellerIds: string[] = [];
  for (let i = 0; i < SELLERS.length; i++) sellerIds.push(await seller(i));

  // re-running replaces the fixture's listings
  const old = await prisma.listing.findMany({ where: { customerId: { in: sellerIds } }, select: { id: true } });
  await prisma.listing.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });

  const store = await mediaStore();
  const marlaPrices = new Map<string, { category: "HOUSE" | "PLOT"; values: number[] }>();
  for (const [n, spec] of LISTINGS.entries()) {
    const k = typeOf(spec.kind);
    const loc = await prisma.locality.findFirst({ where: { slug: spec.area }, select: { id: true, regionId: true, name: true, lat: true, lng: true, parentId: true } });
    if (!loc) {
      console.warn(`skip ${spec.kind} in ${spec.area}: area not found (run scripts/seed_config.py)`);
      continue;
    }
    const sizeLabel = spec.unit === "SQFT" ? `${spec.size.toLocaleString("en-US")} sq ft` : `${spec.size} ${spec.unit === "KANAL" ? "Kanal" : "Marla"}`;
    const title = spec.unit === "SQFT" && spec.beds ? `${spec.beds} bed ${k.label}` : `${sizeLabel} ${k.label}`;
    const jitter = (seed: number) => ((((seed * 9301 + 49297) % 233280) / 233280) - 0.5) * 0.008;
    const published = new Date(Date.now() - ((n * 37) % 50) * DAY - n * 3_600_000);
    const l = await prisma.listing.create({
      data: {
        customerId: sellerIds[spec.seller]!,
        source: SELLERS[spec.seller]!.kind === "AGENCY" ? "AGENCY_POSTED" : "SELF_POSTED",
        slug: `${spec.kind}-${spec.area}-${n + 1}`,
        title,
        description: DESCRIPTION[k.group],
        category: k.value,
        subType: ({ apartment: "flat", villa: "house" } as Record<string, string>)[spec.kind] ?? spec.kind,
        pricePkr: BigInt(spec.price),
        sizeValue: new Prisma.Decimal(spec.size),
        sizeUnit: spec.unit,
        sizeSqft: new Prisma.Decimal(toSqft(spec.size, spec.unit)),
        regionId: loc.regionId,
        localityId: loc.id,
        addressText: spec.street ?? null,
        lat: loc.lat ? new Prisma.Decimal(Number(loc.lat) + jitter(n + 1)) : null,
        lng: loc.lng ? new Prisma.Decimal(Number(loc.lng) + jitter(n + 7)) : null,
        bedrooms: spec.beds ?? null,
        bathrooms: spec.baths ?? null,
        amenities: spec.amenities ?? [],
        yearBuilt: spec.built ?? null,
        storeys: spec.storeys ?? null,
        floor: spec.floor ?? null,
        totalFloors: spec.floors ?? null,
        furnishing: spec.furnishing ?? (k.group === "residential" ? "UNFURNISHED" : null),
        approvedBy: spec.approved ?? null,
        possession: spec.possession ?? null,
        installments: spec.inst ?? false,
        isCorner: spec.corner ?? false,
        isParkFacing: spec.park ?? false,
        isBoulevard: spec.boulevard ?? false,
        status: "APPROVED",
        publishedAt: published,
        createdAt: new Date(published.getTime() - 2 * DAY),
      },
    });
    for (let i = 0; i < 5; i++) {
      const img = await store.putImage(await photo(spec.kind, n * 5 + i), `listings/${l.id}`);
      await prisma.listingImage.create({ data: { listingId: l.id, cloudinaryId: img.id, url: img.url, position: i } });
    }
    if (spec.papers) {
      const doc = await store.putDocument(PDF, `documents/${l.id}`, "papers.pdf");
      await prisma.listingDocument.create({ data: { listingId: l.id, kind: spec.papers, fileName: "papers.pdf", cloudinaryId: doc.id } });
    }
    await prisma.listingStatusEvent.create({ data: { listingId: l.id, status: "APPROVED", createdAt: published } });

    if ((k.value === "HOUSE" || k.value === "PLOT") && spec.unit !== "SQFT") {
      const marla = spec.unit === "KANAL" ? spec.size * 20 : spec.size;
      const key = `${loc.parentId ?? loc.id}|${k.value}`;
      const cur = marlaPrices.get(key) ?? { category: k.value, values: [] };
      cur.values.push(spec.price / marla);
      marlaPrices.set(key, cur);
    }
  }

  // 60 days of area prices around what is listed, for the Price tab comparison
  for (const [key, { category, values }] of marlaPrices) {
    const [localityId] = key.split("|");
    const base = values.reduce((s, v) => s + v, 0) / values.length;
    for (let d = 0; d < 60; d += 2) {
      const day = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - d * DAY);
      const wobble = 1 + Math.sin(d / 5) * 0.06 + ((d * 7919) % 13) / 200 - 0.03;
      await prisma.areaPriceSnapshot.upsert({
        where: { localityId_category_sizeBand_day: { localityId: localityId!, category, sizeBand: "10", day } },
        create: { localityId: localityId!, category, sizeBand: "10", day, medianPerMarla: new Prisma.Decimal(Math.round(base * 1.04 * wobble)), listings: 12 + (d % 9) },
        update: { medianPerMarla: new Prisma.Decimal(Math.round(base * 1.04 * wobble)) },
      });
    }
  }

  const settings: Record<string, Prisma.InputJsonValue> = {
    "site.contact": { whatsapp: "", phone: "+92 319 4941098", email: "leads.info.pk@gmail.com", office: "Office 4, Blue Area, Islamabad", hours: "Mon to Sat, 10 am to 7 pm" },
    "site.social": [
      { name: "Facebook", href: "https://www.facebook.com/example" },
      { name: "Instagram", href: "https://www.instagram.com/example" },
      { name: "LinkedIn", href: "https://www.linkedin.com/company/example" },
      { name: "YouTube", href: "https://www.youtube.com/@example" },
    ],
  };
  for (const [key, value] of Object.entries(settings)) await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });

  console.log(`Buyer fixture: ${LISTINGS.length} live listings, ${marlaPrices.size} area price series.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
