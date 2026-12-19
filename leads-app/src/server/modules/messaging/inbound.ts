import "server-only";
import { Prisma, type MessageStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { hashPhone, normalizePhone } from "@/server/crypto/phone";
import { RECEIPT_AFTER } from "./rules";
import { markUndelivered } from "./stop";

/** The parts of Meta's webhook payload LEADS reads. */
export interface WebhookMessage {
  id: string;
  from: string; // international format, e.g. "923001234567"
  type: string;
  text?: { body?: string };
  /** A tap on a template's quick-reply button. */
  button?: { text?: string };
  /** A tap on a reply button or a list row. */
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
}
export interface WebhookStatus {
  id: string;
  status: string; // "sent" | "delivered" | "read" | "failed"
}

const STATUS: Record<string, MessageStatus> = {
  sent: "SENT",
  delivered: "DELIVERED",
  read: "READ",
  failed: "FAILED",
};

/** What they wrote or tapped; a photo, voice note or anything else is named so a person can look at it. */
export const textOf = (m: WebhookMessage): string =>
  (m.type === "text" ? m.text?.body : (m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title)) ?? `[${m.type} message]`;

/**
 * Stores a reply from a contact we know and queues it for the classifier (SPEC_00 4.5).
 * Contacts are matched by phone hash, so no plain phone number is stored or logged.
 * Meta retries webhooks: a message id already stored is skipped, never stored twice.
 * Returns what happened, for logging.
 */
export async function recordInboundMessage(message: WebhookMessage): Promise<"stored" | "duplicate" | "unknown_sender"> {
  const pepper = env().PHONE_HASH_PEPPER;
  const phone = normalizePhone(message.from);
  if (!pepper || !phone) return "unknown_sender";

  const contact = await prisma.contact.findUnique({
    where: { phoneHash: hashPhone(phone, pepper) },
    select: { id: true },
  });
  if (!contact) return "unknown_sender";

  const body = textOf(message);
  try {
    await prisma.$transaction([
      prisma.message.create({
        data: {
          contactId: contact.id,
          direction: "IN",
          channel: "WA_API",
          body,
          waMessageId: message.id,
          status: "RECEIVED",
        },
      }),
      prisma.jobRequest.create({
        data: {
          type: "CLASSIFY_MESSAGE",
          payload: { waMessageId: message.id },
          dedupeKey: `classify:${message.id}`,
        },
      }),
    ]);
    return "stored";
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "duplicate";
    throw error;
  }
}

/** Delivery receipt for a message we sent, in whatever order they arrive. Unknown ids (e.g. OTP texts) are ignored. */
export async function recordStatusUpdate(status: WebhookStatus): Promise<void> {
  const next = STATUS[status.status];
  const from = next && RECEIPT_AFTER[next];
  if (!from) return;
  if (next === "FAILED") return markUndelivered(status.id, { in: from });
  await prisma.message.updateMany({ where: { waMessageId: status.id, status: { in: from } }, data: { status: next } });
}
