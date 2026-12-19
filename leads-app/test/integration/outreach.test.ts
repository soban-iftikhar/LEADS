import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageStatus, TargetStatus } from "@prisma/client";
import { ALL_GRANTS } from "@/lib/access/modules";
import { protectPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { adminBadges } from "@/server/modules/admin/badges";
import { campaignDetails } from "@/server/modules/admin/campaigns";
import { setContactsAllowed } from "@/server/modules/admin/contacts";
import { decideReply, undoReply } from "@/server/modules/admin/replies";
import { generalSettings, saveGeneralSettings } from "@/server/modules/admin/general";
import { inviteSellers } from "@/server/modules/admin/selection";
import { markSent } from "@/server/modules/admin/send-queue";
import { reviewListing } from "@/server/modules/admin/service";
import { getLead, listLeads } from "@/server/modules/leads/service";
import { recordInboundMessage, recordStatusUpdate } from "@/server/modules/messaging/inbound";
import { capPeriod } from "@/server/modules/messaging/rules";
import { createOrder, payOrder } from "@/server/modules/orders/service";
import { insertUser, resetIdentity } from "./db";

vi.hoisted(() => {
  process.env.PHONE_HASH_PEPPER = Buffer.alloc(32, 1).toString("base64");
  process.env.PHONE_ENC_KEY = Buffer.alloc(32, 2).toString("base64");
});
vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async () => {} }));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));

const DAY = 86_400_000;
const PHONE = "03007654321";
const wa = (phone: string) => `92${phone.slice(1)}`;

async function clean() {
  await resetIdentity();
  await prisma.$executeRawUnsafe("TRUNCATE app.contacts, master.listings, ops.job_requests CASCADE");
  await prisma.messageTemplate.deleteMany({ where: { key: { startsWith: "itest_" } } });
  await prisma.packagePlan.deleteMany({ where: { name: "Itest plan" } });
}

/** A customer's live listing with a paid 2-lead package and a running campaign that has one buyer in it. */
async function world(opts: { target?: TargetStatus; message?: MessageStatus; delivered?: number } = {}) {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city", active: true }, update: { active: true } });
  const where = { regionId: region.id, slug: "test-area" };
  const area = (await prisma.locality.findFirst({ where })) ?? (await prisma.locality.create({ data: { ...where, name: "Test Area" } }));
  const owner = await insertUser({ kind: "OWNER" });
  const listing = await prisma.listing.create({
    data: { customerId: owner, source: "SELF_POSTED", slug: `itest-${crypto.randomUUID()}`, title: "10 Marla house", category: "HOUSE", subType: "house", pricePkr: BigInt(30_000_000), sizeValue: 10, sizeUnit: "MARLA", sizeSqft: 2250, regionId: region.id, localityId: area.id, status: "APPROVED", publishedAt: new Date() },
  });
  const plan = await prisma.packagePlan.create({ data: { name: "Itest plan", leadCount: 2, pricePkr: BigInt(3000) } });
  const order = await prisma.order.create({
    data: { customerId: owner, listingId: listing.id, packagePlanId: plan.id, leadCount: 2, pricePkr: BigInt(3000), pricePerLeadPkr: BigInt(1500), status: "ACTIVE", deliveredCount: opts.delivered ?? 0, windowStartsAt: new Date(Date.now() - DAY), windowEndsAt: new Date(Date.now() + 59 * DAY) },
  });
  const campaign = await prisma.campaign.create({ data: { orderId: order.id, listingId: listing.id, status: "RUNNING", matchParams: { priceWindow: 20, radiusKm: 5, sameType: true }, startedAt: new Date() } });
  const contact = await prisma.contact.create({ data: { ...protectPhone(PHONE), name: "Ali", firstSource: "PORTAL_SELLER" } });
  const target = await prisma.campaignTarget.create({ data: { campaignId: campaign.id, contactId: contact.id, score: 1, status: opts.target ?? "SENT" } });
  const template = await prisma.messageTemplate.create({ data: { key: `itest_${crypto.randomUUID().replaceAll("-", "_")}`, purpose: "BUYER_CAMPAIGN", language: "EN", body: "Salam {{buyer_name}}" } });
  const status = opts.message ?? "SENT";
  const message = await prisma.message.create({
    data: { contactId: contact.id, direction: "OUT", channel: status === "PENDING_STAFF" ? "WA_LINK" : "WA_API", campaignTargetId: target.id, templateId: template.id, body: "Salam Ali", status, waMessageId: `wamid.${crypto.randomUUID()}`, sentAt: status === "SENT" ? new Date() : null },
  });
  await prisma.contactCapCounter.create({ data: { contactId: contact.id, periodStart: capPeriod(message.createdAt), listingsSent: 1 } });
  const staff = await insertUser({ kind: "STAFF" });
  return { owner, listing, plan, order, campaign, contact, target, template, message, area, region, actor: { id: staff, name: "Admin", grants: ALL_GRANTS } };
}

const capUsed = async (contactId: string) => (await prisma.contactCapCounter.findFirst({ where: { contactId } }))?.listingsSent;
const targetStatus = async (id: string) => (await prisma.campaignTarget.findUniqueOrThrow({ where: { id } })).status;

/** Their WhatsApp reply, through the webhook, read by the worker as "not sure" so a person decides. */
async function replied(w: Awaited<ReturnType<typeof world>>, body: string) {
  expect(await recordInboundMessage({ id: `wamid.${crypto.randomUUID()}`, from: wa(PHONE), type: "button", button: { text: body } })).toBe("stored");
  const m = await prisma.message.findFirstOrThrow({ where: { direction: "IN", contactId: w.contact.id }, orderBy: { createdAt: "desc" } });
  expect(m.body).toBe(body);
  return prisma.message.update({ where: { id: m.id }, data: { campaignTargetId: w.target.id, needsReview: true, intent: "OTHER" } });
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("a reply becomes the customer's lead", () => {
  it("reaches only the customer who paid, with what was really said", async () => {
    const w = await world();
    await prisma.message.create({ data: { contactId: w.contact.id, direction: "OUT", channel: "WA_LINK", campaignTargetId: w.target.id, body: "Never sent", status: "FAILED" } });
    const reply = await replied(w, "Yes, interested");
    await decideReply(w.actor, reply.id, "interested");

    const lead = await prisma.lead.findFirstOrThrow({ where: { contactId: w.contact.id } });
    expect(lead).toMatchObject({ customerId: w.owner, listingId: w.listing.id, orderId: w.order.id });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: w.order.id } })).deliveredCount).toBe(1);
    expect((await listLeads(w.owner, {})).items).toHaveLength(1);
    expect((await getLead(w.owner, lead.id)).conversation.map((c) => c.body)).toEqual(["Salam Ali", "Yes, interested"]);

    const other = await insertUser({ kind: "OWNER" });
    await expect(getLead(other, lead.id)).rejects.toMatchObject({ message: "We couldn't find that lead." });

    await undoReply(w.actor, reply.id);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: w.order.id } })).deliveredCount).toBe(0);
    expect(await prisma.lead.count({ where: { contactId: w.contact.id } })).toBe(0);
  });

  it("undoing the lead that filled a package opens the package again", async () => {
    const w = await world({ delivered: 1 });
    const reply = await replied(w, "Yes");
    await decideReply(w.actor, reply.id, "interested");
    // the worker closes a full package
    await prisma.order.update({ where: { id: w.order.id }, data: { status: "COMPLETED" } });
    await prisma.campaign.update({ where: { id: w.campaign.id }, data: { status: "DONE", endedAt: new Date() } });
    await undoReply(w.actor, reply.id);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: w.order.id } })).toMatchObject({ status: "ACTIVE", deliveredCount: 1 });
  });
});

describe("do not contact", () => {
  it("takes back what wasn't sent, and picks up again when allowed", async () => {
    const w = await world({ target: "QUEUED", message: "PENDING_STAFF" });
    expect(await setContactsAllowed(w.actor, [w.contact.id], false)).toBe(1);
    expect(await prisma.message.count({ where: { contactId: w.contact.id } })).toBe(0);
    expect(await capUsed(w.contact.id)).toBe(0);
    expect(await targetStatus(w.target.id)).toBe("STOPPED");

    expect(await setContactsAllowed(w.actor, [w.contact.id], true)).toBe(1);
    expect(await targetStatus(w.target.id)).toBe("QUEUED");
  });

  it("a conversation that had started stays stopped", async () => {
    const w = await world();
    await setContactsAllowed(w.actor, [w.contact.id], false);
    expect(await capUsed(w.contact.id)).toBe(1);
    await setContactsAllowed(w.actor, [w.contact.id], true);
    expect(await targetStatus(w.target.id)).toBe("STOPPED");
  });
});

describe("send queue", () => {
  it("offers a message only while it may go out, and its badge agrees", async () => {
    const w = await world({ target: "QUEUED", message: "PENDING_STAFF" });
    const badge = async () => (await adminBadges()).queue;
    expect(await badge()).toBe(1);
    await prisma.listing.update({ where: { id: w.listing.id }, data: { blockedAt: new Date() } });
    expect(await badge()).toBe(0);
    expect(await markSent(w.actor, [w.message.id])).toBe(0);
    await prisma.listing.update({ where: { id: w.listing.id }, data: { blockedAt: null } });
    expect(await markSent(w.actor, [w.message.id])).toBe(1);
    expect(await prisma.message.findUnique({ where: { id: w.message.id } })).toMatchObject({ status: "SENT", sentByUserId: w.actor.id });
    expect(await markSent(w.actor, [w.message.id])).toBe(0);
  });
});

describe("delivery receipts", () => {
  it("never move a message back, and a failed one frees the buyer's monthly slot", async () => {
    const w = await world();
    const id = w.message.waMessageId!;
    const at = async (status: string) => {
      await recordStatusUpdate({ id, status } as Parameters<typeof recordStatusUpdate>[0]);
      return (await prisma.message.findUniqueOrThrow({ where: { id: w.message.id } })).status;
    };
    expect(await at("read")).toBe("READ");
    expect(await at("delivered")).toBe("READ");
    expect(await at("failed")).toBe("READ");
    expect(await capUsed(w.contact.id)).toBe(1);
    await prisma.message.update({ where: { id: w.message.id }, data: { status: "SENT" } });
    expect(await at("failed")).toBe("FAILED");
    expect(await at("failed")).toBe("FAILED");
    expect(await capUsed(w.contact.id)).toBe(0);
  });
});

describe("campaign details", () => {
  it("say what keeps a campaign from sending", async () => {
    const w = await world();
    const held = async () => (await campaignDetails(w.campaign.id)).lines?.find((l) => l.label === "On hold")?.value;
    await prisma.heartbeat.upsert({ where: { service: "beat" }, create: { service: "beat", beatAt: new Date() }, update: { beatAt: new Date() } });
    expect(await held()).toBeUndefined();
    await prisma.heartbeat.update({ where: { service: "beat" }, data: { beatAt: new Date(Date.now() - 600_000) } });
    expect(await held()).toBe("The outreach worker isn't running");
    await prisma.listing.update({ where: { id: w.listing.id }, data: { status: "PAUSED" } });
    expect(await held()).toBe("The listing isn't live");
  });
});

describe("sellers", () => {
  const ad = (w: Awaited<ReturnType<typeof world>>, contactId: string | null) =>
    prisma.masterListing.create({
      data: {
        platform: "olx", externalId: crypto.randomUUID(), url: "https://www.olx.com.pk/item/1", title: "5 marla house", category: "house", purpose: "sale", priceRaw: "1.5 Crore", pricePkr: BigInt(15_000_000), sizeRaw: "5 Marla", sizeValue: 5, sizeUnit: "marla", sizeSqft: 1125, city: "Test City", locality: "Test Area", locationText: "Test Area",
        listedAt: new Date(), listedAtPrecision: "exact", scrapedAt: new Date(), contentHash: "test", amenities: [], imageUrls: [], contactId, regionId: w.region.id, localityId: w.area.id, sourceRowId: crypto.randomUUID(), sourceSchema: "olx",
      },
    });

  it("get one invite at a time, and none after asking us to stop", async () => {
    const w = await world();
    const stopped = await prisma.contact.create({ data: { ...protectPhone("03007654322"), firstSource: "PORTAL_SELLER", dnc: true } });
    const ads = [await ad(w, w.contact.id), await ad(w, w.contact.id), await ad(w, stopped.id), await ad(w, null)];
    expect(await inviteSellers(w.actor, ads.map((a) => a.id))).toEqual({ invited: 1, waiting: 1, stopped: 1, noNumber: 1 });
    expect(await prisma.jobRequest.count({ where: { type: "PROSPECT_START" } })).toBe(1);
    expect(await inviteSellers(w.actor, ads.map((a) => a.id))).toMatchObject({ invited: 0, waiting: 1 });
  });

  it("hear on WhatsApp when the listing we made for them goes live, once", async () => {
    const w = await world();
    await prisma.user.update({ where: { id: w.owner }, data: { email: `seller.${"a".repeat(24)}@phone.leads.invalid`, source: "ADMIN" } });
    await prisma.listing.update({ where: { id: w.listing.id }, data: { status: "UNDER_REVIEW", source: "PROSPECT_CONVERTED" } });
    await reviewListing({ id: w.actor.id }, w.listing.id, "APPROVE", undefined);
    const jobs = await prisma.jobRequest.findMany({ where: { type: "SEND_MESSAGE" } });
    expect(jobs.map((j) => j.payload)).toEqual([{ kind: "listing_live", listingId: w.listing.id, signupUrl: expect.stringMatching(/\/signup$/) }]);
  });
});

it("a customer can pay once our bank account is saved, and it can't be emptied", async () => {
  const w = await world();
  const kept = await prisma.appSetting.findUnique({ where: { key: "payments.bank_transfer" } });
  await prisma.appSetting.deleteMany({ where: { key: "payments.bank_transfer" } });
  try {
    const { orderId } = await createOrder(w.owner, w.listing.id, w.plan.id);
    await expect(payOrder(w.owner, orderId, "BANK_TRANSFER" as Parameters<typeof payOrder>[2])).rejects.toMatchObject({ message: expect.stringMatching(/isn't set up/) });
    const bank = { bank: "SCB", accountTitle: "LEADS", iban: "PK36SCBL0000001123456702" };
    expect(await saveGeneralSettings(w.actor, { ...(await generalSettings()), bank })).toBe(1);
    expect(await saveGeneralSettings(w.actor, { ...(await generalSettings()), bank: { ...bank } })).toBe(0);
    expect(await payOrder(w.owner, orderId, "BANK_TRANSFER" as Parameters<typeof payOrder>[2])).toMatchObject({ instructions: { iban: bank.iban, reference: expect.stringMatching(/^LD-/) } });
    await expect(saveGeneralSettings(w.actor, { ...(await generalSettings()), bank: null })).rejects.toThrow();
  } finally {
    await prisma.appSetting.deleteMany({ where: { key: "payments.bank_transfer" } });
    if (kept) await prisma.appSetting.create({ data: { key: kept.key, value: kept.value as object } });
  }
});

it("a listing our team deleted can't get a package", async () => {
  const w = await world();
  await prisma.listing.update({ where: { id: w.listing.id }, data: { archivedAt: new Date() } });
  await expect(createOrder(w.owner, w.listing.id, w.plan.id)).rejects.toThrow();
});
