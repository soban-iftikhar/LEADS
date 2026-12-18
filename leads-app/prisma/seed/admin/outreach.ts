import { Prisma, type Intent } from "@prisma/client";
import { encryptPhone, hashPhone } from "@/server/crypto/phone";
import { DAY_MS, type SeedContext } from "./context";
import outreach from "./outreach.json";

const HOUR_MS = 3_600_000;
// unallocated 0399 range, after the ones prisma/seed/admin/selection uses
const fakePhone = (n: number) => `0399${String(7_000_000 + n).padStart(7, "0")}`;

type Spec = (typeof outreach.orders)[number];

/** Rebuilds the seeded orders with their payment, campaign, messages, leads and open replies. */
export async function seedOutreach(ctx: SeedContext) {
  const { prisma } = ctx;
  const plans = await prisma.packagePlan.findMany({ orderBy: [{ sortOrder: "asc" }, { leadCount: "asc" }] });
  if (!plans.length) throw new Error("No package plans: run python scripts/seed_config.py first.");
  let phone = 0;
  let counts = { orders: 0, messages: 0, leads: 0, replies: 0 };
  for (const spec of outreach.orders) {
    const listing = await prisma.listing.findUnique({ where: { slug: `seed-admin-${spec.listing}` }, select: { id: true, title: true, customerId: true, pricePkr: true } });
    if (!listing) continue;
    await clear(ctx, listing.id);
    const plan = plans[Math.min(spec.plan, plans.length - 1)];
    const r = await seedOrder(ctx, spec, listing, plan, () => phone++);
    counts = { orders: counts.orders + 1, messages: counts.messages + r.messages, leads: counts.leads + r.leads, replies: counts.replies + r.replies };
  }
  return `${counts.orders} orders, ${counts.messages} messages, ${counts.leads} leads, ${counts.replies} replies to check`;
}

/** Removes a seeded listing's previous order tree, children first. */
async function clear({ prisma }: SeedContext, listingId: string) {
  const orders = await prisma.order.findMany({ where: { listingId }, select: { id: true } });
  const ids = orders.map((o) => o.id);
  const targets = await prisma.campaignTarget.findMany({ where: { campaign: { orderId: { in: ids } } }, select: { id: true } });
  await prisma.$transaction([
    prisma.leadEvent.deleteMany({ where: { lead: { orderId: { in: ids } } } }),
    prisma.leadReport.deleteMany({ where: { lead: { orderId: { in: ids } } } }),
    prisma.lead.deleteMany({ where: { listingId } }),
    prisma.message.deleteMany({ where: { campaignTargetId: { in: targets.map((t) => t.id) } } }),
    prisma.campaignTarget.deleteMany({ where: { id: { in: targets.map((t) => t.id) } } }),
    prisma.campaign.deleteMany({ where: { orderId: { in: ids } } }),
    prisma.cashback.deleteMany({ where: { orderId: { in: ids } } }),
    prisma.payment.deleteMany({ where: { orderId: { in: ids } } }),
    prisma.order.deleteMany({ where: { id: { in: ids } } }),
  ], { timeout: 120_000, maxWait: 30_000 });
}

type Listing = { id: string; title: string; customerId: string; pricePkr: bigint | null };
type Plan = { id: string; leadCount: number; pricePkr: bigint; deliveryDays: number };

async function seedOrder(ctx: SeedContext, spec: Spec, l: Listing, plan: Plan, nextPhone: () => number) {
  const { prisma, now } = ctx;
  const start = new Date(now.getTime() - spec.startDaysAgo * DAY_MS);
  const order = await prisma.order.create({
    data: {
      customerId: l.customerId,
      listingId: l.id,
      packagePlanId: plan.id,
      leadCount: plan.leadCount,
      pricePkr: plan.pricePkr,
      pricePerLeadPkr: plan.pricePkr / BigInt(plan.leadCount),
      status: "ACTIVE",
      windowStartsAt: start,
      windowEndsAt: new Date(start.getTime() + plan.deliveryDays * DAY_MS),
      deliveredCount: spec.leads.length,
      createdAt: start,
      payments: { create: { provider: spec.method, amountPkr: plan.pricePkr, status: "SUCCEEDED", createdAt: start } },
    },
  });
  const campaign = await prisma.campaign.create({ data: { orderId: order.id, listingId: l.id, status: spec.campaign as "RUNNING" | "PAUSED", matchParams: {}, startedAt: start } });
  const say = `Assalam o alaikum. A ${l.title} is for sale${l.pricePkr ? ` at PKR ${(Number(l.pricePkr) / 10_000_000).toFixed(2)} Cr` : ""}. Interested?`;
  const target = async (name: string, status: Prisma.CampaignTargetCreateInput["status"], at: Date) => {
    const p = fakePhone(nextPhone());
    const contact = await prisma.contact.upsert({
      where: { phoneHash: hashPhone(p, env("PHONE_HASH_PEPPER")) },
      create: { phoneHash: hashPhone(p, env("PHONE_HASH_PEPPER")), phoneEnc: encryptPhone(p, env("PHONE_ENC_KEY")), name, firstSource: "PORTAL_SELLER" },
      update: { name, dnc: false, dncReason: null, dncAt: null, archivedAt: null },
    });
    const t = await prisma.campaignTarget.create({ data: { campaignId: campaign.id, contactId: contact.id, score: new Prisma.Decimal(0.8), status, updatedAt: at } });
    await prisma.message.create({ data: { contactId: contact.id, campaignTargetId: t.id, direction: "OUT", channel: "WA_API", body: say, status: "READ", createdAt: at, sentAt: at } });
    return { contact, t };
  };
  let messages = 0;
  for (let i = 0; i < spec.sent; i++, messages++) await target(`Buyer ${i + 1}`, "SENT", new Date(start.getTime() + ((i + 1) * DAY_MS) / 3));
  for (const [i, [name, said]] of spec.leads.entries()) {
    const at = new Date(now.getTime() - (i + 1) * 20 * HOUR_MS);
    const { contact, t } = await target(name as string, said ? "CONVERTED" : "FORM_SUBMITTED", at);
    if (said) await prisma.message.create({ data: { contactId: contact.id, campaignTargetId: t.id, direction: "IN", channel: "WA_API", body: said, status: "RECEIVED", intent: "INTERESTED", intentConfidence: new Prisma.Decimal(0.93), createdAt: at } });
    await prisma.lead.create({ data: { contactId: contact.id, listingId: l.id, customerId: l.customerId, orderId: order.id, source: said ? "CAMPAIGN_REPLY" : "CAMPAIGN_FORM", countsTowardOrder: true, buyerName: name as string, deliveredAt: at } });
    messages += said ? 2 : 1;
  }
  for (const r of spec.replies) {
    const at = new Date(now.getTime() - r.hoursAgo * HOUR_MS);
    const { contact, t } = await target(r.name, "REPLIED", new Date(at.getTime() - 3 * HOUR_MS));
    await prisma.message.create({ data: { contactId: contact.id, campaignTargetId: t.id, direction: "IN", channel: "WA_API", body: r.said, status: "RECEIVED", intent: r.guess as Intent, intentConfidence: new Prisma.Decimal(r.confidence), classifierModel: "seed", needsReview: true, createdAt: at } });
    messages += 2;
  }
  return { messages, leads: spec.leads.length, replies: spec.replies.length };
}

function env(name: "PHONE_HASH_PEPPER" | "PHONE_ENC_KEY"): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} must be set.`);
  return v;
}
