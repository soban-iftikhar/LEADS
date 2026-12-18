import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_GRANTS } from "@/lib/access/modules";
import { parseListParams } from "@/lib/admin/resource";
import { protectPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { addBuyer } from "@/server/modules/admin/buyers";
import { addLead } from "@/server/modules/admin/leads";
import { addOrder, listOrders, payCashback } from "@/server/modules/admin/orders";
import { recordPayment } from "@/server/modules/admin/payments";
import { insertUser, resetIdentity } from "./db";

// the keys come before anything reads the environment
vi.hoisted(() => {
  process.env.PHONE_HASH_PEPPER = Buffer.alloc(32, 1).toString("base64");
  process.env.PHONE_ENC_KEY = Buffer.alloc(32, 2).toString("base64");
});
vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async () => {} }));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));

const BUYER = "0311 1234561";
const OTHER = "0311 1234562";
const SELLER = "0311 1234563";
const made: { plans: string[]; orders: string[] } = { plans: [], orders: [] };

const actor = async () => ({ id: await insertUser({ kind: "STAFF" }), name: "Admin", grants: ALL_GRANTS });

/** A live listing of a new owner, whose number is SELLER (a number belongs to one panel account). */
async function listing(sellerNumber = true) {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city", active: true }, update: { active: true } });
  const area = { regionId: region.id, slug: "test-area" };
  const locality = (await prisma.locality.findFirst({ where: area })) ?? (await prisma.locality.create({ data: { ...area, name: "Test Area" } }));
  const owner = await insertUser({ kind: "OWNER" });
  if (sellerNumber) await prisma.user.update({ where: { id: owner }, data: { phoneHash: protectPhone("03111234563").phoneHash } });
  return prisma.listing.create({ data: { customerId: owner, source: "SELF_POSTED", slug: `l-${crypto.randomUUID()}`, title: "5 Marla House", category: "HOUSE", sizeUnit: "MARLA", sizeValue: 5, sizeSqft: 1125, localityId: locality.id, pricePkr: BigInt(1_000_000), status: "APPROVED", publishedAt: new Date(), regionId: region.id } });
}

async function plan() {
  const p = await prisma.packagePlan.create({ data: { name: `Test ${crypto.randomUUID()}`, leadCount: 10, pricePkr: BigInt(10_000) } });
  made.plans.push(p.id);
  return p;
}

/** A package on the listing, as the worker leaves it. */
async function order(l: { id: string; customerId: string }, data: { status: "ACTIVE" | "EXPIRED"; leadCount: number; deliveredCount: number; cashback?: number }) {
  const day = 86_400_000;
  const ended = data.status === "EXPIRED";
  const o = await prisma.order.create({
    data: {
      customerId: l.customerId,
      listingId: l.id,
      packagePlanId: (await plan()).id,
      leadCount: data.leadCount,
      deliveredCount: data.deliveredCount,
      pricePkr: BigInt(1_000 * data.leadCount),
      pricePerLeadPkr: BigInt(1_000),
      status: data.status,
      windowStartsAt: new Date(Date.now() - (ended ? 70 : 5) * day),
      windowEndsAt: new Date(Date.now() + (ended ? -10 : 55) * day),
      ...(data.cashback ? { cashback: { create: { undeliveredCount: data.cashback, amountPkr: BigInt(1_000 * data.cashback) } } } : {}),
    },
  });
  made.orders.push(o.id);
  return o;
}

const numbers = [BUYER, OTHER].map((n) => protectPhone(n.replace(/\s/g, "")).phoneHash);

beforeEach(resetIdentity);
afterEach(async () => {
  await resetIdentity();
  await prisma.jobRequest.deleteMany({ where: { dedupeKey: { in: made.orders.map((id) => `campaign-start:${id}`) } } });
  await prisma.packagePlan.deleteMany({ where: { id: { in: made.plans } } });
  await prisma.contact.deleteMany({ where: { phoneHash: { in: numbers } } });
  made.plans = [];
  made.orders = [];
});
afterAll(() => prisma.$disconnect());

describe("Add lead", () => {
  it("counts toward the running package until it is full, once per buyer", async () => {
    const [me, l] = [await actor(), await listing()];
    const o = await order(l, { status: "ACTIVE", leadCount: 1, deliveredCount: 0 });

    const first = await addLead(me, { listingId: l.id, buyerName: "Sara", phone: BUYER, stage: "NEW" });
    expect(await prisma.lead.findUniqueOrThrow({ where: { id: first } })).toMatchObject({ orderId: o.id, countsTowardOrder: true, source: "BUYER_INQUIRY", customerId: l.customerId });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).deliveredCount).toBe(1);
    expect(await prisma.contact.findUniqueOrThrow({ where: { phoneHash: numbers[0] } })).toMatchObject({ purgeAt: null, firstSource: "INQUIRY" });
    expect(await prisma.notification.count({ where: { userId: l.customerId, type: "LEAD_DELIVERED" } })).toBe(1);

    // the package is full: the next one is a lead, but extra
    const second = await addLead(me, { listingId: l.id, buyerName: "Bilal", phone: OTHER, stage: "NEW" });
    expect(await prisma.lead.findUniqueOrThrow({ where: { id: second } })).toMatchObject({ countsTowardOrder: false });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).deliveredCount).toBe(1);

    await expect(addLead(me, { listingId: l.id, buyerName: "Sara", phone: BUYER, stage: "NEW" })).rejects.toMatchObject({ errors: { phone: expect.any(String) } });
    await expect(addLead(me, { listingId: l.id, buyerName: "Me", phone: SELLER, stage: "NEW" })).rejects.toMatchObject({ errors: { phone: "That's the seller's own number" } });
    await expect(addLead(me, { listingId: l.id, buyerName: "X", phone: "12345", stage: "NEW" })).rejects.toMatchObject({ errors: { phone: expect.any(String) } });
    expect(await prisma.auditLog.count({ where: { action: "lead.created" } })).toBe(2);
  });

  it("only for a live listing", async () => {
    const [me, l] = [await actor(), await listing()];
    await prisma.listing.update({ where: { id: l.id }, data: { status: "PAUSED" } });
    await expect(addLead(me, { listingId: l.id, buyerName: "Sara", phone: BUYER, stage: "NEW" })).rejects.toMatchObject({ errors: { listingId: expect.any(String) } });
  });
});

describe("Add buyer", () => {
  it("makes a phone sign-in account once, even when a seller has the number", async () => {
    const me = await actor();
    await listing(); // a seller with SELLER: panel and buyer site keep their own numbers
    await addBuyer(me, "Sara", SELLER);
    const u = await prisma.user.findFirstOrThrow({ where: { kind: "BUYER" }, include: { buyer: true } });
    expect(u).toMatchObject({ fullName: "Sara", status: "ACTIVE", source: "ADMIN", phoneHash: protectPhone("03111234563").phoneHash });
    expect(u.email.endsWith("@phone.leads.invalid")).toBe(true);
    expect(u.buyer?.name).toBe("Sara");
    await expect(addBuyer(me, "Sara again", SELLER)).rejects.toMatchObject({ errors: { phone: expect.any(String) } });
    expect(await prisma.auditLog.count({ where: { action: "buyer.created", entityId: u.id } })).toBe(1);
  });
});

describe("Record payment", () => {
  it("confirms a transfer made outside the app and starts the package, once", async () => {
    const [me, l, p] = [await actor(), await listing(), await plan()];
    await addOrder(me, l.id, p.id);
    const o = await prisma.order.findFirstOrThrow({ where: { listingId: l.id } });
    made.orders.push(o.id);

    await recordPayment(me, o.id, " TRX-1 ");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("ACTIVE");
    expect(await prisma.payment.findFirstOrThrow({ where: { orderId: o.id } })).toMatchObject({ status: "SUCCEEDED", providerRef: "TRX-1" });
    expect(await prisma.auditLog.count({ where: { action: { in: ["payment.recorded", "payment.confirmed"] } } })).toBe(2);
    await expect(recordPayment(me, o.id, "TRX-2")).rejects.toMatchObject({ errors: { orderId: expect.any(String) } });

    // a reference belongs to one payment
    const l2 = await listing(false);
    await addOrder(me, l2.id, p.id);
    const o2 = await prisma.order.findFirstOrThrow({ where: { listingId: l2.id } });
    made.orders.push(o2.id);
    await expect(recordPayment(me, o2.id, "TRX-1")).rejects.toMatchObject({ errors: { reference: expect.any(String) } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o2.id } })).status).toBe("PENDING_PAYMENT");
  });
});

describe("Cashback paid", () => {
  it("is shown as due, recorded once and the customer is told", async () => {
    const [me, l] = [await actor(), await listing()];
    const o = await order(l, { status: "EXPIRED", leadCount: 5, deliveredCount: 3, cashback: 2 });
    await order(l, { status: "ACTIVE", leadCount: 5, deliveredCount: 0 });

    const due = await listOrders(parseListParams({ tab: "cashback" }));
    expect(due.total).toBe(1);
    expect(due.rows[0]).toMatchObject({ id: o.id, cells: { status: { label: "Cashback due" } }, meta: { missed: "2" } });

    expect(await payCashback(me, o.id, " TRX-9 ")).toContain("2,000");
    expect(await prisma.cashback.findUniqueOrThrow({ where: { orderId: o.id } })).toMatchObject({ status: "PAID", providerRef: "TRX-9", paidAt: expect.any(Date) });
    const told = await prisma.notification.findFirstOrThrow({ where: { userId: l.customerId, type: "CASHBACK_PAID" } });
    expect(told.payload).toEqual({ orderId: o.id, amountPkr: "2000", undeliveredCount: 2 });
    expect((await listOrders(parseListParams({ tab: "cashback" }))).total).toBe(0);

    await expect(payCashback(me, o.id, "")).rejects.toThrow("already paid");
    const running = made.orders[1];
    await expect(payCashback(me, running, "")).rejects.toThrow("no cashback");
    expect(await prisma.auditLog.count({ where: { action: "cashback.paid" } })).toBe(1);
  });
});
