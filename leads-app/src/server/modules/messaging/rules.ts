import type { MessageStatus, Prisma } from "@prisma/client";

/** Message rules the outreach screens, the webhook and the customer's view share. */

/** Statuses of a message that went out. One waiting to go (QUEUED, PENDING_STAFF) or refused (FAILED) never reached anyone. */
export const SENT: MessageStatus[] = ["SENT", "DELIVERED", "READ"];

/** What was really said between us and a person: what went out and what came in. */
export const spoken = { status: { in: [...SENT, "RECEIVED"] } } satisfies Prisma.MessageWhereInput;

/**
 * Delivery receipts can arrive late or out of order (Meta retries them). Each may only follow these,
 * so a message that was read never goes back to delivered.
 */
export const RECEIPT_AFTER: Partial<Record<MessageStatus, MessageStatus[]>> = {
  SENT: ["QUEUED"],
  DELIVERED: ["QUEUED", "SENT"],
  READ: ["QUEUED", "SENT", "DELIVERED"],
  FAILED: ["QUEUED", "SENT"],
};

/** Start of the monthly cap period: the calendar month in UTC (python-service leads/messaging/rules.py month_start). */
export const capPeriod = (at: Date) => new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
