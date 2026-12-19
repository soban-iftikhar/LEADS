import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_GRANTS } from "@/lib/access/modules";
import { parseListParams } from "@/lib/admin/resource";
import { prisma } from "@/server/db";
import { deleteBuyers, setBuyersActive } from "@/server/modules/admin/buyers";
import { listAllListings, saveListing, setListingsActive } from "@/server/modules/admin/listings";
import { archiveRecords, unarchiveRecords } from "@/server/modules/admin/records";
import { addOrder } from "@/server/modules/admin/orders";
import { reviewListing } from "@/server/modules/admin/service";
import { deleteUsers, setUsersActive } from "@/server/modules/admin/users";
import { propertyBySlug } from "@/server/modules/buyer/catalog";
import { insertUser, resetIdentity } from "./db";

vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async () => {} }));
// the page cache only exists inside a running Next.js server
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidatePath: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));

const actor = async () => ({ id: await insertUser({ kind: "STAFF" }), name: "Admin", grants: ALL_GRANTS });
async function listing() {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city", active: true }, update: { active: true } });
  const area = { regionId: region.id, slug: "test-area" };
  const locality = (await prisma.locality.findFirst({ where: area })) ?? (await prisma.locality.create({ data: { ...area, name: "Test Area" } }));
  return prisma.listing.create({ data: { customerId: await insertUser({ kind: "OWNER" }), source: "SELF_POSTED", slug: `l-${crypto.randomUUID()}`, title: "5 Marla House", category: "HOUSE", sizeUnit: "MARLA", sizeValue: 5, sizeSqft: 1125, localityId: locality.id, pricePkr: BigInt(1_000_000), status: "APPROVED", publishedAt: new Date(), regionId: region.id } });
}
const total = async (query: Record<string, string> = {}) => (await listAllListings(parseListParams(query))).total;
const user = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

beforeEach(resetIdentity);
afterAll(() => prisma.$disconnect());

describe("listings", () => {
  it("a blocked or deleted listing leaves the buyer site and comes back", async () => {
    const [me, l] = [await actor(), await listing()];
    const onSite = async () => !!(await propertyBySlug(l.slug!).catch(() => null));
    expect(await onSite()).toBe(true);

    expect(await setListingsActive(me, [l.id], false)).toBe(1);
    expect(await setListingsActive(me, [l.id], false)).toBe(0);
    expect(await onSite()).toBe(false);
    await setListingsActive(me, [l.id], true);
    expect(await onSite()).toBe(true);

    await archiveRecords(me, "listing", [l.id], "listing");
    expect(await onSite()).toBe(false);
    expect([await total(), await total({ tab: "archived" })]).toEqual([0, 1]);
    await unarchiveRecords(me, "listing", [l.id], "listing");
    expect([await total(), await total({ tab: "archived" })]).toEqual([1, 0]);
  });

  const facts = { category: "HOUSE", sizeUnit: "MARLA", sizeValue: "10", pricePkr: 2_000_000, bedrooms: 3, bathrooms: null } as const;

  it("saves an edit of a live listing without a new review, and marks it paused", async () => {
    const [me, l] = [await actor(), await listing()];
    const input = { ...facts, id: l.id, localityId: l.localityId! };
    await saveListing(me, input);
    expect(await prisma.listing.findUnique({ where: { id: l.id } })).toMatchObject({ title: "10 Marla house", pricePkr: BigInt(2_000_000), bedrooms: 3, bathrooms: null, status: "APPROVED" });
    await saveListing(me, { ...input, state: "PAUSED" });
    expect((await prisma.listing.findUnique({ where: { id: l.id } }))!.status).toBe("PAUSED");
    await expect(saveListing(me, { ...input, state: "REJECTED" })).rejects.toMatchObject({ errors: { stateNote: expect.any(String) } });
    expect(await prisma.auditLog.count({ where: { action: "listing.updated", entityId: l.id } })).toBe(3);
  });

  it("adds one for a customer, approves it and sells it a package", async () => {
    const me = await actor();
    const { customerId, localityId } = await listing();
    await saveListing(me, { ...facts, customerId, localityId: localityId! });
    const l = await prisma.listing.findFirstOrThrow({ where: { customerId, status: "UNDER_REVIEW" } });
    await reviewListing(me, l.id, "APPROVE", undefined);
    const plan = await prisma.packagePlan.create({ data: { name: `Test ${crypto.randomUUID()}`, leadCount: 10, pricePkr: BigInt(10_000) } });
    await addOrder(me, l.id, plan.id);
    expect(await prisma.payment.count({ where: { order: { listingId: l.id, status: "PENDING_PAYMENT" }, status: "PENDING" } })).toBe(1);
    await expect(saveListing(me, { ...facts, customerId: me.id, localityId: localityId! })).rejects.toMatchObject({ errors: { customerId: expect.any(String) } });
  });
});

describe("accounts", () => {
  it("blocks, unblocks and removes users, never yourself", async () => {
    const [me, id] = [await actor(), await insertUser({ kind: "OWNER" })];
    await setUsersActive(me, [id], false);
    expect((await user(id)).status).toBe("SUSPENDED");
    await setUsersActive(me, [id], true);
    expect((await user(id)).status).toBe("ACTIVE");
    await expect(setUsersActive(me, [me.id], false)).rejects.toThrow(/yourself/);
    await expect(deleteUsers(me, [me.id])).rejects.toThrow(/yourself/);
    expect(await deleteUsers(me, [id])).toBe(1);
    expect((await user(id)).deletedAt).not.toBeNull();
  });

  it("the buyers screen only touches buyers", async () => {
    const [me, buyer, owner] = [await actor(), await insertUser({ kind: "BUYER" }), await insertUser({ kind: "OWNER" })];
    await prisma.user.update({ where: { id: buyer }, data: { phoneVerifiedAt: new Date() } });
    expect(await setBuyersActive(me, [buyer, owner], false)).toBe(1);
    expect(await deleteBuyers(me, [buyer, owner])).toBe(1);
    expect((await user(owner)).deletedAt).toBeNull();
  });
});
