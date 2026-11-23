import "server-only";
import type { Intent, Prisma, TargetStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { notifyUser } from "@/server/modules/notifications/service";
import type { AdminActor } from "./guard";

/**
 * Replies the AI wasn't sure about (ADMIN_BUILD 6.5). A person reads the reply and says what it
 * means; the decision is applied at once and can be undone from the toast.
 */

export const MEANINGS = ["interested", "question", "later", "not_interested", "stop"] as const;
export type Meaning = (typeof MEANINGS)[number];

const FOLLOW_UP_DAYS = 30;

const effect: Record<Meaning, { intent: Intent; target: TargetStatus }> = {
  interested: { intent: "INTERESTED", target: "CONVERTED" },
  question: { intent: "QUESTION", target: "REPLIED" },
  later: { intent: "OTHER", target: "NO_REPLY" },
  not_interested: { intent: "NOT_INTERESTED", target: "NOT_INTERESTED" },
  stop: { intent: "STOP", target: "STOPPED" },
};

const GUESS: Record<Intent, string> = { INTERESTED: "Interested", QUESTION: "Question", OTHER: "Not now", NOT_INTERESTED: "Not interested", STOP: "Stop messaging", ANGRY: "Stop messaging" };

const waiting = { direction: "IN", needsReview: true } satisfies Prisma.MessageWhereInput;

export async function replyInbox() {
  const rows = await prisma.message.findMany({
    where: waiting,
    orderBy: { createdAt: "asc" },
    select: { id: true, body: true, createdAt: true, contact: { select: { name: true } } },
  });
  return rows.map((m) => ({ id: m.id, name: m.contact.name ?? "Unknown buyer", last: m.body, at: m.createdAt.toISOString() }));
}

export async function replyThread(messageId: string) {
  const m = await prisma.message.findFirst({
    where: { id: messageId, ...waiting },
    select: {
      id: true,
      intent: true,
      intentConfidence: true,
      contact: { select: { name: true } },
      campaignTarget: { select: { id: true, campaign: { select: { listing: { select: { title: true, pricePkr: true, locality: { select: { name: true } } } } } } } },
    },
  });
  if (!m) return null;
  const thread = await prisma.message.findMany({
    where: m.campaignTarget ? { campaignTargetId: m.campaignTarget.id } : { id: m.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, direction: true, body: true, status: true, createdAt: true },
  });
  const listing = m.campaignTarget?.campaign.listing;
  return {
    id: m.id,
    name: m.contact.name ?? "Unknown buyer",
    property: listing ? [listing.title, listing.locality?.name].filter(Boolean).join(" in ") : "No campaign",
    guess: m.intent ? GUESS[m.intent] : "No guess",
    confidence: m.intentConfidence === null ? null : Number(m.intentConfidence),
    messages: thread.map((t) => ({ id: t.id, mine: t.direction === "OUT", body: t.body, status: t.status, at: t.createdAt.toISOString() })),
  };
}

type Applied = { leadId?: string; jobId?: string; dnc?: boolean; deliveredTo?: string };

/** Apply a person's reading of a reply. */
export async function decideReply(actor: AdminActor, messageId: string, meaning: Meaning): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const m = await tx.message.findFirst({
      where: { id: messageId, ...waiting },
      select: {
        id: true,
        intent: true,
        contactId: true,
        contact: { select: { name: true, dnc: true } },
        campaignTarget: { select: { id: true, status: true, campaign: { select: { orderId: true, listingId: true, listing: { select: { title: true, customerId: true, locality: { select: { name: true } } } } } } } },
      },
    });
    if (!m) throw notFound("That reply was already checked.");
    const e = effect[meaning];
    const applied: Applied = {};
    const c = m.campaignTarget?.campaign;

    if (meaning === "interested") {
      if (!c) throw conflict("This reply isn't from a campaign, so there's no listing to send it to.");
      applied.leadId = await deliverLead(tx, m.contactId, m.contact.name, c, m.id);
      applied.deliveredTo = c.listing.customerId;
    }
    if (meaning === "question" || meaning === "later") {
      const job = await tx.jobRequest.create({
        data: {
          type: "SEND_MESSAGE",
          payload: { messageId: m.id, contactId: m.contactId, kind: meaning === "question" ? "ai_answer" : "follow_up" },
          requestedById: actor.id,
          runAfter: new Date(Date.now() + (meaning === "later" ? FOLLOW_UP_DAYS * 86_400_000 : 0)),
        },
      });
      applied.jobId = job.id;
    }
    if (meaning === "stop" && !m.contact.dnc) {
      await tx.contact.update({ where: { id: m.contactId }, data: { dnc: true, dncReason: "STOP_REQUEST", dncAt: new Date() } });
      applied.dnc = true;
    }
    await tx.message.update({ where: { id: m.id }, data: { needsReview: false, intent: e.intent } });
    if (m.campaignTarget) await tx.campaignTarget.update({ where: { id: m.campaignTarget.id }, data: { status: e.target } });
    await audit(tx, {
      actorId: actor.id,
      action: "reply.decided",
      entity: "message",
      entityId: m.id,
      before: { intent: m.intent, targetStatus: m.campaignTarget?.status ?? null },
      after: { meaning, ...applied },
      summary: summaryFor(meaning, m.contact.name ?? "a buyer", c?.listing.title),
      ip: actor.ip,
    });
  });
}

const summaryFor = (meaning: Meaning, who: string, listing?: string) =>
  ({
    interested: `Delivered ${who} as a lead${listing ? ` for ${listing}` : ""}`,
    question: `Asked the AI to answer ${who}`,
    later: `Follow up with ${who} in ${FOLLOW_UP_DAYS} days`,
    not_interested: `Marked ${who} not interested`,
    stop: `Stopped messaging ${who}`,
  })[meaning];

type Campaign = { orderId: string; listingId: string; listing: { title: string; customerId: string; locality: { name: string } | null } };

/** One buyer + one listing, once (DR-10); never to a suspended customer. */
async function deliverLead(tx: Prisma.TransactionClient, contactId: string, name: string | null, c: Campaign, messageId: string): Promise<string> {
  const customer = await tx.user.findUnique({ where: { id: c.listing.customerId }, select: { status: true } });
  if (customer?.status !== "ACTIVE") throw conflict("This customer is suspended, so leads are on hold.");
  if (await tx.lead.findUnique({ where: { contactId_listingId: { contactId, listingId: c.listingId } }, select: { id: true } })) throw conflict("This buyer is already a lead for this listing.");
  const said = await tx.message.findUnique({ where: { id: messageId }, select: { body: true } });
  const lead = await tx.lead.create({ data: { contactId, listingId: c.listingId, customerId: c.listing.customerId, orderId: c.orderId, source: "CAMPAIGN_REPLY", countsTowardOrder: true, buyerName: name } });
  await tx.order.update({ where: { id: c.orderId }, data: { deliveredCount: { increment: 1 } } });
  await notifyUser(tx, c.listing.customerId, "LEAD_DELIVERED", { leadId: lead.id, buyerName: name ?? "A buyer", listingTitle: c.listing.title, localityName: c.listing.locality?.name ?? "", said: said?.body ?? null });
  return lead.id;
}

/** Undo the last decision on a reply: everything it changed goes back, and it waits again. */
export async function undoReply(actor: AdminActor, messageId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ where: { action: "reply.decided", entityId: messageId }, orderBy: { createdAt: "desc" } });
    const m = await tx.message.findUnique({ where: { id: messageId }, select: { needsReview: true, contactId: true, campaignTargetId: true } });
    if (!last || !m || m.needsReview) throw conflict("There's nothing to undo for that reply.");
    const before = (last.before ?? {}) as { intent?: Intent | null; targetStatus?: TargetStatus | null };
    const applied = (last.after ?? {}) as Applied & { meaning?: Meaning };
    if (applied.leadId) {
      const lead = await tx.lead.findUnique({ where: { id: applied.leadId }, select: { orderId: true, customerStage: true } });
      if (lead && lead.customerStage !== "NEW") throw conflict("The customer has already worked this lead, so it can't be taken back.");
      if (lead) {
        await tx.lead.delete({ where: { id: applied.leadId } });
        if (lead.orderId) await tx.order.update({ where: { id: lead.orderId }, data: { deliveredCount: { decrement: 1 } } });
        // and the "new lead" notice it sent, if the customer hasn't opened it yet
        if (applied.deliveredTo) await tx.notification.deleteMany({ where: { userId: applied.deliveredTo, type: "LEAD_DELIVERED", readAt: null, payload: { path: ["leadId"], equals: applied.leadId } } });
      }
    }
    if (applied.jobId) await tx.jobRequest.deleteMany({ where: { id: applied.jobId, status: "PENDING" } });
    if (applied.dnc) await tx.contact.update({ where: { id: m.contactId }, data: { dnc: false, dncReason: null, dncAt: null } });
    await tx.message.update({ where: { id: messageId }, data: { needsReview: true, intent: before.intent ?? null } });
    if (m.campaignTargetId && before.targetStatus) await tx.campaignTarget.update({ where: { id: m.campaignTargetId }, data: { status: before.targetStatus } });
    await audit(tx, { actorId: actor.id, action: "reply.undone", entity: "message", entityId: messageId, summary: "Undid a reply decision", ip: actor.ip });
  });
}
