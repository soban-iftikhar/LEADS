import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ListingStatus, OrderStatus } from "@prisma/client";
import { ALL_GRANTS } from "@/lib/access/modules";
import { protectPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { editLead, leadForm, setLeadStage } from "@/server/modules/admin/leads";
import { listingMoves, setListingState } from "@/server/modules/admin/listings";
import { editOrder, setOrderState } from "@/server/modules/admin/orders";
import { setPaymentState } from "@/server/modules/admin/payments";
import { setReportState } from "@/server/modules/admin/reports";
import { insertUser, resetIdentity } from "./db";

vi.hoisted(() => {
  process.env.PHONE_HASH_PEPPER = Buffer.alloc(32, 1).toString("base64");
  process.env.PHONE_ENC_KEY = Buffer.alloc(32, 2).toString("base64");
});
vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async () => {} }));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));

const DAY = 86_400_000;

async function clean() {
  await resetIdentity();
  await prisma.$executeRawUnsafe("TRUNCATE app.contacts, ops.job_requests CASCADE");
  await prisma.packagePlan.deleteMany({ where: { name: "Itest plan" } });
}
beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

async function world(opts: { listing?: ListingStatus; order?: OrderStatus; delivered?: number } = {}) {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city", active: true }, update: { active: true } });
  const where = { regionId: region.id, slug: "test-area" };
  const area = (await prisma.locality.findFirst({ where })) ?? (await prisma.locality.create({ data: { ...where, name: "Test Area" } }));
  const owner = await insertUser({ kind: "OWNER" });
  const actor = { id: await insertUser({ kind: "STAFF" }), name: "Admin", grants: ALL_GRANTS };
  const listing = await prisma.listing.create({
    data: { customerId: owner, source: "SELF_POSTED", slug: `itest-${crypto.randomUUID()}`, title: "10 Marla house", category: "HOUSE", pricePkr: BigInt(30_000_000), sizeValue: 10, sizeUnit: "MARLA", sizeSqft: 2250, regionId: region.id, localityId: area.id, status: opts.listing ?? "APPROVED" },
  });
  const plan = await prisma.packagePlan.create({ data: { name: "Itest plan", leadCount: 4, pricePkr: BigInt(4000) } });
  const running = (opts.order ?? "ACTIVE") === "ACTIVE";
  const order = await prisma.order.create({
    data: { customerId: owner, listingId: listing.id, packagePlanId: plan.id, leadCount: 4, pricePkr: BigInt(4000), pricePerLeadPkr: BigInt(1000), status: opts.order ?? "ACTIVE", deliveredCount: opts.delivered ?? 0, ...(running ? { windowStartsAt: new Date(Date.now() - DAY), windowEndsAt: new Date(Date.now() + 59 * DAY) } : {}) },
  });
  return { owner, actor, listing, order };
}
const status = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).status;
const order = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { cashback: true, payments: true } });

describe("a listing's approval by hand", () => {
  it("goes to every status and back, telling the customer why", async () => {
    const w = await world();
    const go = (to: string, note = "") => setListingState(w.actor, w.listing.id, to, note);
    await expect(go("REJECTED")).rejects.toMatchObject({ errors: { note: expect.any(String) } });
    for (const [to, note] of [["REJECTED", "Photos of another house"], ["APPROVED", ""], ["UNDER_REVIEW", ""], ["NEEDS_INFO", "Add the size"], ["APPROVED", ""], ["PAUSED", ""], ["APPROVED", ""]] as const) {
      await go(to, note);
      expect(await status(w.listing.id)).toBe(to);
    }
    expect(await prisma.notification.count({ where: { userId: w.owner, type: "LISTING_REJECTED" } })).toBe(1);
    expect(await prisma.listingReview.count({ where: { listingId: w.listing.id } })).toBe(4);
  });

  it("pays back a sold listing's missing leads, and can put it on sale again", async () => {
    const w = await world({ delivered: 1 });
    await setListingState(w.actor, w.listing.id, "SOLD", "");
    expect(await order(w.order.id)).toMatchObject({ status: "EXPIRED", cashback: { undeliveredCount: 3, amountPkr: BigInt(3000) } });
    await setListingState(w.actor, w.listing.id, "APPROVED", "");
    expect(await prisma.listing.findUnique({ where: { id: w.listing.id } })).toMatchObject({ status: "APPROVED", soldAt: null });
  });

  it("leaves drafts and removed listings to their owner, and needs the right to approve", async () => {
    expect(listingMoves("DRAFT")).toEqual([]);
    expect(listingMoves("ARCHIVED")).toEqual([]);
    expect(listingMoves("REJECTED").map((m) => m.value)).not.toContain("SOLD");
    const w = await world({ listing: "UNDER_REVIEW" });
    const helper = { ...w.actor, grants: { ...ALL_GRANTS, listings: ["view", "update", "viewAll"] } } as typeof w.actor;
    await expect(setListingState(helper, w.listing.id, "APPROVED", "")).rejects.toMatchObject({ status: 403 });
    expect(await status(w.listing.id)).toBe("UNDER_REVIEW");
  });
});

describe("orders and payments by hand", () => {
  it("cancels an unpaid order, opens it again and starts it once paid", async () => {
    const w = await world({ order: "PENDING_PAYMENT" });
    await setOrderState(w.actor, w.order.id, "cancelled");
    expect((await order(w.order.id)).status).toBe("CANCELLED");
    await setOrderState(w.actor, w.order.id, "unpaid");
    expect(await order(w.order.id)).toMatchObject({ status: "PENDING_PAYMENT", payments: [{ status: "PENDING" }] });
    await setOrderState(w.actor, w.order.id, "paid");
    const o = await order(w.order.id);
    expect(o).toMatchObject({ status: "ACTIVE", payments: [{ status: "SUCCEEDED" }] });

    // the money goes back: no package, no campaign
    await setPaymentState(w.actor, o.payments[0]!.id, "REFUNDED");
    expect(await order(w.order.id)).toMatchObject({ status: "CANCELLED", payments: [{ status: "REFUNDED" }] });
    expect(await prisma.jobRequest.count({ where: { type: "CAMPAIGN_START", status: "PENDING" } })).toBe(0);
    await expect(setPaymentState(w.actor, o.payments[0]!.id, "SUCCEEDED")).rejects.toMatchObject({ status: 409 });
  });

  it("marks a transfer failed and waits for it again", async () => {
    const w = await world({ order: "PENDING_PAYMENT" });
    const p = await prisma.payment.create({ data: { orderId: w.order.id, provider: "BANK_TRANSFER", providerRef: "LD-ITEST", amountPkr: BigInt(4000), status: "PENDING" } });
    await setPaymentState(w.actor, p.id, "FAILED");
    expect((await order(w.order.id)).status).toBe("PENDING_PAYMENT");
    await setPaymentState(w.actor, p.id, "PENDING");
    expect((await order(w.order.id)).payments).toMatchObject([{ status: "PENDING" }]);
  });

  it("ends a running package with cashback, and changes its leads and last day", async () => {
    const w = await world({ delivered: 2 });
    const day = new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10);
    await expect(editOrder(w.actor, w.order.id, day, 1)).rejects.toMatchObject({ errors: { leadCount: "2 are already delivered" } });
    await editOrder(w.actor, w.order.id, day, 6);
    expect((await order(w.order.id)).leadCount).toBe(6);
    await setOrderState(w.actor, w.order.id, "ended");
    expect(await order(w.order.id)).toMatchObject({ status: "EXPIRED", cashback: { undeliveredCount: 4, amountPkr: BigInt(4000), status: "PENDING" } });
    await expect(setOrderState(w.actor, w.order.id, "ended")).rejects.toMatchObject({ status: 409 });
  });
});

describe("leads and reports by hand", () => {
  async function lead(w: Awaited<ReturnType<typeof world>>) {
    const contact = await prisma.contact.create({ data: { ...protectPhone("03007654321"), name: "Sara", firstSource: "INQUIRY" } });
    return prisma.lead.create({ data: { contactId: contact.id, listingId: w.listing.id, customerId: w.owner, orderId: w.order.id, source: "BUYER_INQUIRY", countsTowardOrder: true, buyerName: "Sara" } });
  }

  it("sets a lead's stage and its follow-up day", async () => {
    const w = await world({ delivered: 1 });
    const l = await lead(w);
    await setLeadStage(w.actor, l.id, "VIEWING");
    await editLead(w.actor, { id: l.id, buyerName: "Sara", stage: "VIEWING", followUpOn: "2027-01-05" });
    expect(await leadForm(l.id)).toMatchObject({ stage: "VIEWING", followUpOn: "2027-01-05" });
    await editLead(w.actor, { id: l.id, buyerName: "Sara", stage: "VIEWING", followUpOn: "" });
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).followUpAt).toBeNull();
    await expect(setLeadStage(w.actor, l.id, "SOMETHING")).rejects.toMatchObject({ status: 409 });
  });

  it("can accept a report it rejected before, once", async () => {
    const w = await world({ delivered: 1 });
    const l = await lead(w);
    const r = await prisma.leadReport.create({ data: { leadId: l.id, reason: "WRONG_NUMBER", status: "OPEN" } });
    await expect(setReportState(w.actor, r.id, "REJECTED", "")).rejects.toMatchObject({ errors: { note: expect.any(String) } });
    await setReportState(w.actor, r.id, "REJECTED", "The number works");
    expect((await order(w.order.id)).deliveredCount).toBe(1);
    await setReportState(w.actor, r.id, "UPHELD", "");
    expect((await order(w.order.id)).deliveredCount).toBe(0);
    await expect(setReportState(w.actor, r.id, "REJECTED", "Again")).rejects.toMatchObject({ status: 409 });
  });
});
