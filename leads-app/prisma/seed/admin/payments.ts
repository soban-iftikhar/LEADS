import type { PaymentStatus } from "@prisma/client";
import { daysAgo, type SeedContext } from "./context";
import payments from "./payments.json";

/** Orders awaiting payment (a bank transfer to confirm, a failed card). Runs after outreach. */
export async function seedPayments(ctx: SeedContext) {
  const { prisma } = ctx;
  const plans = await prisma.packagePlan.findMany({ orderBy: [{ sortOrder: "asc" }, { leadCount: "asc" }] });
  let n = 0;
  for (const p of payments.pending) {
    const listing = await prisma.listing.findUnique({ where: { slug: `seed-admin-${p.listing}` }, select: { id: true, customerId: true } });
    const plan = plans[Math.min(p.plan, plans.length - 1)];
    if (!listing || !plan) continue;
    const at = daysAgo(ctx, p.daysAgo);
    await prisma.order.create({
      data: {
        customerId: listing.customerId,
        listingId: listing.id,
        packagePlanId: plan.id,
        leadCount: plan.leadCount,
        pricePkr: plan.pricePkr,
        pricePerLeadPkr: plan.pricePkr / BigInt(plan.leadCount),
        status: "PENDING_PAYMENT",
        createdAt: at,
        payments: { create: { provider: p.provider, providerRef: p.reference, amountPkr: plan.pricePkr, status: p.status as PaymentStatus, createdAt: at } },
      },
    });
    n++;
  }
  return n;
}
