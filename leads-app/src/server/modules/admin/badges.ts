import "server-only";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";

/** Counters on the admin menu: work that is waiting for a person. */
export async function adminBadges() {
  const [review, replies, queue, reports, approvals, support] = await Promise.all([
    prisma.listing.count({ where: { status: "UNDER_REVIEW", ...notArchived() } }),
    prisma.message.count({ where: { direction: "IN", needsReview: true } }),
    // wa.me messages waiting for a person (seller invites, or campaigns that are running)
    prisma.message.count({ where: { direction: "OUT", status: "PENDING_STAFF", OR: [{ campaignTargetId: null }, { campaignTarget: { campaign: { status: "RUNNING", archivedAt: null } } }] } }),
    prisma.leadReport.count({ where: { status: "OPEN", ...notArchived() } }),
    prisma.user.count({ where: { status: "PENDING_APPROVAL" } }),
    prisma.supportRequest.count({ where: { status: "OPEN" } }),
  ]);
  return { review, replies, queue, reports, approvals, support };
}
