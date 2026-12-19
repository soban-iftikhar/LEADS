import "server-only";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";
import { toSend } from "./send-queue";

/** Counters on the admin menu: work that is waiting for a person. */
export async function adminBadges() {
  const [review, replies, queue, reports, approvals, support] = await Promise.all([
    prisma.listing.count({ where: { status: "UNDER_REVIEW", ...notArchived() } }),
    prisma.message.count({ where: { direction: "IN", needsReview: true } }),
    prisma.message.count({ where: toSend }),
    prisma.leadReport.count({ where: { status: "OPEN", ...notArchived() } }),
    prisma.user.count({ where: { status: "PENDING_APPROVAL" } }),
    prisma.supportRequest.count({ where: { status: "OPEN" } }),
  ]);
  return { review, replies, queue, reports, approvals, support };
}
