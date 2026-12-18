// Demo activity for the screens the other seeds leave empty: names and numbers for the
// market seed's placeholder buyers, buyer visits, saved listings, contact taps,
// contact-page messages and complaints, the wa.me send queue, and duplicate clusters
// (only when there are none). Dates fall in the last week (visits run into next week).
//
//   npm run db:seed:presentation   (after the dev, buyer and admin seeds)
//
// Idempotent: rows are keyed by natural keys or a "DEMO-" marker and replaced on
// every run. It refuses to run in production.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { encryptPhone, hashPhone } from "@/server/crypto/phone";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}
const { PHONE_HASH_PEPPER, PHONE_ENC_KEY } = process.env;
if (!PHONE_HASH_PEPPER || !PHONE_ENC_KEY) {
  console.error("PHONE_HASH_PEPPER and PHONE_ENC_KEY must be set (same values as python-service/.env).");
  process.exit(1);
}

const PEPPER: string = PHONE_HASH_PEPPER;
const KEY: string = PHONE_ENC_KEY;
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.now();

// small deterministic generator so re-runs produce the same rows
let state = 20261218;
const rand = () => ((state = (state * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const withinLastWeek = () => new Date(now - rand() * 7 * DAY);
const ref = (id: string) => `LDS-${id.replace(/-/g, "").slice(0, 5).toUpperCase()}`;
const fakePhone = (n: number) => `0399${String(8_000_000 + n).padStart(7, "0")}`; // unallocated range

const SLOTS = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"] as const;
const VISIT_NOTES = [null, null, "Will come with family", "Please share the exact pin", "Evening is better for me", "Can the owner be there?", null] as const;

const MESSAGES = [
  ["A listing", "Is the G-13 house still available? I could not reach the seller on WhatsApp."],
  ["Buying a property", "I am looking for a 10 marla house in Bahria Phase 8 under 3 crore. Can you help?"],
  ["My account", "I saved a few listings but they are not showing on my phone."],
  ["Selling on LEADS", "How do the lead packages work for a single plot owner?"],
  ["Something else", "Do you cover Gulberg Greens and Park View City?"],
  ["A listing", "The photos on the DHA plot look old. Are there new ones?"],
  ["Buying a property", "Need a flat near Blue Area for rent-to-own, budget 1.2 crore."],
  ["Selling on LEADS", "Can an agency post more than 20 listings at once?"],
  ["My account", "I changed my number, how do I update it?"],
  ["Something else", "Great website, very easy to use. Thanks!"],
] as const;
const COMPLAINTS = [
  ["Property already sold", "Visited on Saturday and the guard said the house was sold last month."],
  ["Seller asked for advance money", "The seller asked for 50,000 token money before showing the plot."],
  ["Wrong details on a listing", "Listing says corner plot but it is the second plot from the corner."],
  ["Seller was rude or misleading", "Price on the site was 2.1 crore but the seller said 2.6 on the phone."],
  ["Website or app problem", "The visit booking page kept loading and never confirmed."],
  ["Something else", "Same house is listed twice with different prices."],
] as const;
const NAMES = ["Imran Shah", "Rabia Noor", "Adeel Khan", "Mehwish Tariq", "Saad Butt", "Amna Riaz", "Waqas Ali", "Sidra Anwar", "Junaid Iqbal", "Noor Fatima", "Tariq Mehmood", "Kiran Asif", "Omer Farooq", "Hina Sheikh", "Zeeshan Haider", "Maria Javed"] as const;

const FIRST = ["Ahmed", "Ali", "Hassan", "Usman", "Bilal", "Hamza", "Faisal", "Zain", "Saad", "Asad", "Ayesha", "Fatima", "Sana", "Hira", "Maryam", "Zainab", "Amna", "Iqra", "Rabia", "Mahnoor"] as const;
const LAST = ["Khan", "Ahmed", "Malik", "Butt", "Qureshi", "Sheikh", "Raza", "Chaudhry", "Abbasi", "Awan", "Mirza", "Siddiqui", "Hussain", "Javed", "Iqbal"] as const;

/** The market seed's placeholder buyers ("Buyer G-13 17", no phone) become verified buyers with names. */
async function dressPlaceholderBuyers(): Promise<number> {
  const raw = await prisma.user.findMany({
    where: { kind: "BUYER", email: { startsWith: "seed-buyer-", endsWith: "@example.test" } },
    select: { id: true },
    orderBy: { email: "asc" },
  });
  for (const [i, u] of raw.entries()) {
    const phone = fakePhone(1_000_000 + i);
    const createdAt = new Date(now - (1 + rand() * 30) * DAY);
    const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
    await prisma.user.update({
      where: { id: u.id },
      data: {
        fullName: name,
        phoneHash: hashPhone(phone, PEPPER),
        phoneEnc: encryptPhone(phone, KEY),
        phoneVerifiedAt: createdAt,
        createdAt,
        lastLoginAt: rand() < 0.85 ? new Date(Math.max(createdAt.getTime(), now - rand() * 7 * DAY)) : null,
      },
    });
  }
  return raw.length;
}

async function main() {
  const dressed = await dressPlaceholderBuyers();
  const buyers = await prisma.user.findMany({
    where: { kind: "BUYER", phoneVerifiedAt: { not: null }, status: "ACTIVE" },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 400,
  });
  const listings = await prisma.listing.findMany({
    where: { status: "APPROVED", archivedAt: null, blockedAt: null },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (!buyers.length || !listings.length) throw new Error("Need buyers and approved listings first: run the dev, buyer and admin seeds.");

  // saved listings: most buyers save 0-4 listings
  const saved = new Map<string, { buyerUserId: string; listingId: string; createdAt: Date }>();
  for (const b of buyers) {
    const n = Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const listingId = pick(listings).id;
      saved.set(`${b.id}:${listingId}`, { buyerUserId: b.id, listingId, createdAt: withinLastWeek() });
    }
  }
  const buyerIds = buyers.map((b) => b.id);
  await prisma.savedListing.deleteMany({ where: { buyerUserId: { in: buyerIds } } });
  await prisma.savedListing.createMany({ data: [...saved.values()], skipDuplicates: true });

  // contact taps
  const contacts = buyers.slice(0, 220).flatMap((b) =>
    Array.from({ length: 1 + Math.floor(rand() * 3) }, () => ({
      buyerUserId: b.id,
      listingId: pick(listings).id,
      kind: pick(["NUMBER", "WHATSAPP", "WHATSAPP", "EMAIL"] as const),
      createdAt: withinLastWeek(),
    })),
  );
  await prisma.buyerContact.deleteMany({ where: { buyerUserId: { in: buyerIds } } });
  await prisma.buyerContact.createMany({ data: contacts });

  // visits: booked last week, for days from 5 days ago to 7 days ahead
  const visits = new Map<string, { listingId: string; buyerUserId: string; day: Date; slot: string; note: string | null; status: string; createdAt: Date }>();
  for (const b of buyers.slice(0, 120)) {
    const offset = Math.floor(rand() * 13) - 5;
    const d = new Date(now + offset * DAY);
    const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const slot = pick(SLOTS);
    const listingId = pick(listings).id;
    const status = offset < 0 ? pick(["CONFIRMED", "CONFIRMED", "CANCELLED"]) : pick(["REQUESTED", "REQUESTED", "CONFIRMED"]);
    const createdAt = new Date(Math.min(now - HOUR, day.getTime() - (1 + rand() * 3) * DAY));
    visits.set(`${listingId}:${b.id}:${day.toISOString()}:${slot}`, { listingId, buyerUserId: b.id, day, slot, note: pick(VISIT_NOTES), status, createdAt });
  }
  await prisma.visitRequest.deleteMany({ where: { buyerUserId: { in: buyerIds } } });
  await prisma.visitRequest.createMany({ data: [...visits.values()] });

  // contact-page messages and complaints, marked with a DEMO- reference
  await prisma.supportRequest.deleteMany({ where: { ref: { startsWith: "DEMO-" } } });
  const support = [
    ...MESSAGES.map(([topic, body], i) => ({ kind: "MESSAGE", topic, body, listingRef: null as string | null, consent: false, i })),
    ...COMPLAINTS.map(([topic, body], i) => ({ kind: "COMPLAINT", topic, body, listingRef: ref(pick(listings).id), consent: true, i: i + MESSAGES.length })),
  ];
  await prisma.supportRequest.createMany({
    data: support.map((s) => {
      const createdAt = withinLastWeek();
      const closed = s.i % 3 === 0;
      const name = NAMES[s.i % NAMES.length];
      const phone = fakePhone(s.i);
      return {
        ref: `DEMO-${s.kind === "COMPLAINT" ? "CMP" : "MSG"}-${String(s.i + 1).padStart(3, "0")}`,
        kind: s.kind,
        name,
        phoneHash: hashPhone(phone, PEPPER),
        phoneEnc: encryptPhone(phone, KEY),
        email: s.kind === "MESSAGE" ? `${name.split(" ")[0].toLowerCase()}@example.com` : null,
        topic: s.topic,
        listingRef: s.listingRef,
        body: s.body,
        consent: s.consent,
        status: closed ? "CLOSED" : "OPEN",
        createdAt,
        closedAt: closed ? new Date(Math.min(now, createdAt.getTime() + (2 + rand() * 30) * HOUR)) : null,
      };
    }),
  });

  // send queue: wa.me messages of running campaigns, 30 waiting and 40 sent this week
  // (marked by a "demo-q-" wa_message_id so a re-run replaces them)
  await prisma.$executeRaw`DELETE FROM app.messages WHERE wa_message_id LIKE 'demo-q-%'`;
  const queued = await prisma.$executeRaw`
    WITH t AS (
      SELECT ct.id AS target_id, ct.contact_id, COALESCE(c.name, 'there') AS buyer_name,
             COALESCE(m.title, 'property') AS title, COALESCE(m.price_pkr, 0) AS price,
             row_number() OVER (ORDER BY ct.created_at, ct.id) AS n
      FROM app.campaign_targets ct
      JOIN app.campaigns cp ON cp.id = ct.campaign_id AND cp.status = 'RUNNING' AND cp.archived_at IS NULL
      JOIN app.contacts c ON c.id = ct.contact_id
      LEFT JOIN master.listings m ON m.id = ct.source_master_listing_id
    ), tpl AS (
      SELECT id, body, row_number() OVER (ORDER BY id) AS k, count(*) OVER () AS total
      FROM config.message_templates WHERE purpose = 'BUYER_CAMPAIGN'
    )
    INSERT INTO app.messages (id, contact_id, direction, channel, campaign_target_id, template_id, body, wa_message_id, status, created_at, sent_at)
    SELECT gen_random_uuid(), t.contact_id, 'OUT', 'WA_LINK', t.target_id, tpl.id,
           replace(replace(replace(tpl.body, '{{buyer_name}}', split_part(t.buyer_name, ' ', 1)), '{{listing_title}}', t.title),
                   '{{price}}', 'Rs ' || round(t.price / 100000.0)::text || ' lakh'),
           'demo-q-' || t.n,
           (CASE WHEN t.n <= 30 THEN 'PENDING_STAFF' WHEN t.n % 3 = 0 THEN 'DELIVERED' WHEN t.n % 3 = 1 THEN 'READ' ELSE 'SENT' END)::app."MessageStatus",
           now() - (t.n * interval '97 minutes'),
           CASE WHEN t.n > 30 THEN now() - (t.n * interval '97 minutes') + interval '20 minutes' END
    FROM t JOIN tpl ON tpl.k = 1 + t.n % tpl.total
    WHERE t.n <= 70`;

  // duplicate clusters: only when the detector has made none, so real groups are never replaced
  let clusterSource: string[][] = [];
  if ((await prisma.listingCluster.count()) === 0) {
    // group master listings with the same locality, size and price seen on two portals
    clusterSource = (
      await prisma.$queryRaw<{ ids: string[] }[]>`
        SELECT (array_agg(id ORDER BY listed_at))[1:3]::text[] AS ids
        FROM master.listings
        WHERE locality_id IS NOT NULL
        GROUP BY locality_id, category, size_sqft, price_pkr
        HAVING count(*) > 1 AND count(DISTINCT platform) > 1
        LIMIT 12`
    ).map((r) => r.ids);
  }
  await prisma.listingCluster.createMany({
    data: clusterSource.map((ids) => ({ canonicalMasterListingId: ids[0], memberIds: ids, createdAt: withinLastWeek() })),
  });

  console.log(
    `buyers dressed ${dressed}, queue ${queued}, saved ${saved.size}, contacts ${contacts.length}, visits ${visits.size}, support ${support.length}, clusters ${clusterSource.length}`,
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
