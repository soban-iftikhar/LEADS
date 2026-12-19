import "server-only";
import type { DncReason, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { capPeriod } from "./rules";

/**
 * Do-not-contact from the web app: a person presses Stop, or sets it on a contact. It does what the
 * worker does when someone writes "stop" (python-service leads/agents/classifier.py stop_contact).
 */

type Unsent = { contactId: string; templateId: string | null; createdAt: Date };

/** First messages about a property that never reached their buyer don't count toward the monthly cap. */
export async function giveBackCap(tx: Prisma.TransactionClient, messages: Unsent[]): Promise<void> {
  const ids = messages.flatMap((m) => (m.templateId ? [m.templateId] : []));
  if (!ids.length) return;
  const counted = new Set((await tx.messageTemplate.findMany({ where: { id: { in: ids }, purpose: "BUYER_CAMPAIGN" }, select: { id: true } })).map((t) => t.id));
  for (const m of messages) {
    if (m.templateId && counted.has(m.templateId))
      await tx.contactCapCounter.updateMany({ where: { contactId: m.contactId, periodStart: capPeriod(m.createdAt), listingsSent: { gt: 0 } }, data: { listingsSent: { decrement: 1 } } });
  }
}

/** Nothing reaches this person any more: flagged, unsent messages taken back, their campaigns and invites stopped. */
export async function stopContact(tx: Prisma.TransactionClient, contactId: string, reason: DncReason): Promise<void> {
  await tx.contact.updateMany({ where: { id: contactId, dnc: false }, data: { dnc: true, dncReason: reason, dncAt: new Date() } });
  const unsent = { contactId, direction: "OUT", status: { in: ["QUEUED", "PENDING_STAFF"] } } satisfies Prisma.MessageWhereInput;
  const gone = await tx.message.findMany({ where: unsent, select: { id: true, contactId: true, templateId: true, createdAt: true } });
  await tx.message.deleteMany({ where: { id: { in: gone.map((m) => m.id) } } });
  await giveBackCap(tx, gone);
  await tx.campaignTarget.updateMany({ where: { contactId, status: { in: ["QUEUED", "SENT", "REPLIED", "NO_REPLY"] } }, data: { status: "STOPPED" } });
  await tx.prospectOutreach.updateMany({ where: { contactId, status: { notIn: ["CONVERTED", "DECLINED", "STOPPED"] } }, data: { status: "STOPPED" } });
}

/**
 * They can be messaged again. Campaigns and invites that were stopped before anything reached them
 * pick up where they were; a conversation that had started stays stopped.
 */
export async function allowContact(tx: Prisma.TransactionClient, contactId: string, actorId: string): Promise<void> {
  await tx.contact.update({ where: { id: contactId }, data: { dnc: false, dncReason: null, dncAt: null } });
  const untouched = { contactId, status: "STOPPED", messages: { none: {} } } as const;
  await tx.campaignTarget.updateMany({ where: { ...untouched, campaign: { status: { not: "DONE" } } }, data: { status: "QUEUED" } });
  const invites = await tx.prospectOutreach.findMany({ where: untouched, select: { id: true } });
  for (const p of invites) {
    await tx.prospectOutreach.update({ where: { id: p.id }, data: { status: "SELECTED" } });
    await tx.jobRequest.create({ data: { type: "PROSPECT_START", payload: { prospectOutreachId: p.id }, requestedById: actorId } });
  }
}

/** A message WhatsApp accepted and then couldn't deliver (the number has no WhatsApp). */
export async function markUndelivered(waMessageId: string, from: Prisma.EnumMessageStatusFilter): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const m = await tx.message.findFirst({ where: { waMessageId, status: from }, select: { id: true, contactId: true, templateId: true, createdAt: true } });
    if (!m) return;
    const { count } = await tx.message.updateMany({ where: { id: m.id, status: from }, data: { status: "FAILED" } });
    if (count) await giveBackCap(tx, [m]);
  });
}
