import "../env";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { listVisits, decideVisit, today } from "@/server/modules/visits/service";
import { insertUser, resetIdentity } from "./db";

// Visits belong to the seller of the listing, and one phone may sit on a buyer and a panel account.

const DAY = 86_400_000;

async function visitFor(customerId: string, inDays: number) {
  const region = await prisma.region.upsert({ where: { slug: "test-city" }, create: { name: "Test City", slug: "test-city" }, update: {} });
  const listing = await prisma.listing.create({ data: { customerId, source: "SELF_POSTED", slug: `l-${crypto.randomUUID()}`, title: "5 Marla House", category: "HOUSE", sizeUnit: "MARLA", regionId: region.id } });
  const buyerUserId = await insertUser({ kind: "BUYER" });
  return prisma.visitRequest.create({ data: { listingId: listing.id, buyerUserId, day: new Date(today().getTime() + inDays * DAY), slot: "10:00" } });
}

beforeEach(resetIdentity);
afterAll(() => prisma.$disconnect());

describe("seller visits", () => {
  it("shows and changes only the seller's own visits", async () => {
    const [mine, other] = [await insertUser({ kind: "OWNER" }), await insertUser({ kind: "OWNER" })];
    const visit = await visitFor(mine, 2);
    expect((await listVisits(mine)).upcoming.map((v) => v.id)).toEqual([visit.id]);
    expect(await listVisits(other)).toEqual({ upcoming: [], past: [] });

    await expect(decideVisit(other, visit.id, "CANCELLED")).rejects.toMatchObject({ status: 404 });
    expect(await decideVisit(mine, visit.id, "CONFIRMED")).toEqual({ status: "CONFIRMED" });
  });

  it("a past visit can't be answered any more", async () => {
    const mine = await insertUser({ kind: "AGENT" });
    const visit = await visitFor(mine, -1);
    expect((await listVisits(mine)).past).toHaveLength(1);
    await expect(decideVisit(mine, visit.id, "CONFIRMED")).rejects.toMatchObject({ status: 409 });
  });
});

describe("one phone", () => {
  it("fits one buyer and one panel account, never two of a kind", async () => {
    const give = async (kind: "BUYER" | "OWNER" | "AGENT") => prisma.user.update({ where: { id: await insertUser({ kind }) }, data: { phoneHash: "same" } });
    await give("BUYER");
    await give("OWNER");
    await expect(give("AGENT")).rejects.toMatchObject({ code: "P2002" });
    await expect(give("BUYER")).rejects.toMatchObject({ code: "P2002" });
  });
});
