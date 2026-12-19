import "server-only";
import type { Intent, Prisma, ProspectStatus, TargetStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { requestSellerForm } from "@/server/modules/forms/seller";
import { allowContact, stopContact } from "@/server/modules/messaging/stop";
import { notifyUser } from "@/server/modules/notifications/service";
import type { AdminActor } from "./guard";
import { returnLeadToPackage } from "./reports";

/**
 * Replies the AI wasn't sure about (ADMIN_BUILD 6.5). A person reads the reply and says what it
 * means; the decision is applied at once and can be undone from the toast.
 *
 * Replies come from buyers in a campaign and from sellers we invited (prospects). A seller's yes
 * sends them our form ("form", DR-63) or makes the listing at once (prospect-listing.ts); a seller's question is answered by a person on
 * WhatsApp, so it is only marked handled.
 */

export const MEANINGS = ["interested", "form", "question", "later", "not_interested", "stop"] as const;
export type Meaning = (typeof MEANINGS)[number];

const FOLLOW_UP_DAYS = 30;

const effect: Record<Meaning, { intent: Intent; target: TargetStatus }> = {
  interested: { intent: "INTERESTED", target: "CONVERTED" },
  form: { intent: "INTERESTED", target: "REPLIED" },
  question: { intent: "QUESTION", target: "REPLIED" },
  later: { intent: "OTHER", target: "NO_REPLY" },
  not_interested: { intent: "NOT_INTERESTED", target: "NOT_INTERESTED" },
  stop: { intent: "STOP", target: "STOPPED" },
};

const GUESS: Record<Intent, string> = { INTERESTED: "Interested", QUESTION: "Question", OTHER: "Not now", NOT_INTERESTED: "Not interested", STOP: "Stop messaging", ANGRY: "Stop messaging" };

const waiting = { direction: "IN", needsReview: true } satisfies Prisma.MessageWhereInput;

/** What a seller's prospect becomes for each reading (STOP also sets do-not-contact). */
const SELLER_STATUS: Partial<Record<Meaning, ProspectStatus>> = { form: "INTERESTED", question: "REPLIED", not_interested: "DECLINED", stop: "STOPPED" };

const unknown = (seller: boolean) => (seller ? "Unknown seller" : "Unknown buyer");

export async function replyInbox() {
  const rows = await prisma.message.findMany({
    where: waiting,
    orderBy: { createdAt: "asc" },
    select: { id: true, body: true, createdAt: true, prospectOutreachId: true, contact: { select: { name: true } } },
  });
  return rows.map((m) => ({ id: m.id, name: m.contact.name ?? unknown(!!m.prospectOutreachId), last: m.body, at: m.createdAt.toISOString() }));
}

/** The prospect behind a waiting reply when it comes from a seller we invited, else null. */
export async function sellerOfReply(messageId: string): Promise<string | null> {
  const m = await prisma.message.findFirst({ where: { id: messageId, ...waiting }, select: { prospectOutreachId: true } });
  return m?.prospectOutreachId ?? null;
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
      prospectOutreach: { select: { id: true, masterListing: { select: { title: true, locality: true } } } },
    },
  });
  if (!m) return null;
  const thread = await prisma.message.findMany({
    where: m.campaignTarget ? { campaignTargetId: m.campaignTarget.id } : m.prospectOutreach ? { prospectOutreachId: m.prospectOutreach.id } : { id: m.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, direction: true, body: true, status: true, createdAt: true },
  });
  const listing = m.campaignTarget?.campaign.listing;
  const ad = m.prospectOutreach?.masterListing;
  return {
    id: m.id,
    name: m.contact.name ?? unknown(!!ad),
    seller: !!ad,
    property: listing ? [listing.title, listing.locality?.name].filter(Boolean).join(" in ") : ad ? `Seller · ${[ad.title, ad.locality].filter(Boolean).join(" in ")}` : "No campaign",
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
        prospectOutreach: { select: { id: true, status: true } },
      },
    });
    if (!m) throw notFound("That reply was already checked.");
    const e = effect[meaning];
    const applied: Applied = {};
    const c = m.campaignTarget?.campaign;
    const seller = m.prospectOutreach;

    if (seller) {
      // a seller's yes makes their listing (prospect-listing.ts); "not now" has no follow-up for sellers
      if (meaning === "interested") throw conflict("Use Make listing for a seller who said yes.");
      if (meaning === "later") throw conflict("For a seller, answer them yourself on WhatsApp, then mark it handled.");
      if (meaning === "form") applied.jobId = await requestSellerForm(tx, actor.id, seller.id);
      const next = SELLER_STATUS[meaning];
      if (next && seller.status !== "CONVERTED") await tx.prospectOutreach.update({ where: { id: seller.id }, data: { status: next } });
    } else if (meaning === "form") {
      throw conflict("Only sellers we invited get the form.");
    } else if (meaning === "interested") {
      if (!c) throw conflict("This reply isn't from a campaign, so there's no listing to send it to.");
      applied.leadId = await deliverLead(tx, m.contactId, m.contact.name, c, m.id);
      applied.deliveredTo = c.listing.customerId;
    }
    if (!seller && (meaning === "question" || meaning === "later")) {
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
    if (meaning === "stop") {
      await stopContact(tx, m.contactId, "STOP_REQUEST");
      applied.dnc = !m.contact.dnc;
    }
    await tx.message.update({ where: { id: m.id }, data: { needsReview: false, intent: e.intent } });
    if (m.campaignTarget) await tx.campaignTarget.update({ where: { id: m.campaignTarget.id }, data: { status: e.target } });
    await audit(tx, {
      actorId: actor.id,
      action: "reply.decided",
      entity: "message",
      entityId: m.id,
      before: { intent: m.intent, targetStatus: m.campaignTarget?.status ?? null, prospectStatus: seller?.status ?? null },
      after: { meaning, ...applied },
      summary: seller ? sellerSummary(meaning, m.contact.name ?? "a seller") : summaryFor(meaning, m.contact.name ?? "a buyer", c?.listing.title),
      ip: actor.ip,
    });
  });
}

const summaryFor = (meaning: Meaning, who: string, listing?: string) =>
  ({
    interested: `Delivered ${who} as a lead${listing ? ` for ${listing}` : ""}`,
    form: `Sent ${who} the form`,
    question: `Asked the AI to answer ${who}`,
    later: `Follow up with ${who} in ${FOLLOW_UP_DAYS} days`,
    not_interested: `Marked ${who} not interested`,
    stop: `Stopped messaging ${who}`,
  })[meaning];

const sellerSummary = (meaning: Meaning, who: string) =>
  ({
    interested: `Made ${who}'s listing`,
    form: `Sent the details form to ${who}`,
    question: `Answering ${who}'s question by hand`,
    later: `Follow up with ${who}`,
    not_interested: `Marked seller ${who} not interested`,
    stop: `Stopped messaging seller ${who}`,
  })[meaning];

type Campaign = { orderId: string; listingId: string; listing: { title: string; customerId: string; locality: { name: string } | null } };

/** One buyer + one listing, once (DR-10); never to a suspended customer. */
async function deliverLead(tx: Prisma.TransactionClient, contactId: string, name: string | null, c: Campaign, messageId: string): Promise<string> {
  const customer = await tx.user.findUnique({ where: { id: c.listing.customerId }, select: { status: true } });
  if (customer?.status !== "ACTIVE") throw conflict("This customer is suspended, so leads are on hold.");
  if (await tx.lead.findUnique({ where: { contactId_listingId: { contactId, listingId: c.listingId } }, select: { id: true } })) throw conflict("This buyer is already a lead for this listing.");
  const said = await tx.message.findUnique({ where: { id: messageId }, select: { body: true } });
  // it counts while the package still owes leads; the outreach worker ends a full package on its next round
  const order = await tx.order.findUnique({ where: { id: c.orderId }, select: { status: true, leadCount: true, deliveredCount: true } });
  const counts = order?.status === "ACTIVE" && order.deliveredCount < order.leadCount;
  const lead = await tx.lead.create({ data: { contactId, listingId: c.listingId, customerId: c.listing.customerId, orderId: c.orderId, source: "CAMPAIGN_REPLY", countsTowardOrder: counts, buyerName: name } });
  if (counts) await tx.order.update({ where: { id: c.orderId }, data: { deliveredCount: { increment: 1 } } });
  // a lead's number is kept past the 60-day purge of strangers' numbers
  await tx.contact.update({ where: { id: contactId }, data: { purgeAt: null } });
  await notifyUser(tx, c.listing.customerId, "LEAD_DELIVERED", { leadId: lead.id, buyerName: name ?? "A buyer", listingTitle: c.listing.title, localityName: c.listing.locality?.name ?? "", said: said?.body ?? null });
  return lead.id;
}

/** Undo the last decision on a reply: everything it changed goes back, and it waits again. */
export async function undoReply(actor: AdminActor, messageId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const last = await tx.auditLog.findFirst({ where: { action: "reply.decided", entityId: messageId }, orderBy: { createdAt: "desc" } });
    const m = await tx.message.findUnique({ where: { id: messageId }, select: { needsReview: true, contactId: true, campaignTargetId: true, prospectOutreachId: true } });
    if (!last || !m || m.needsReview) throw conflict("There's nothing to undo for that reply.");
    const before = (last.before ?? {}) as { intent?: Intent | null; targetStatus?: TargetStatus | null; prospectStatus?: ProspectStatus | null };
    const applied = (last.after ?? {}) as Applied & { meaning?: Meaning };
    if (applied.leadId) {
      const lead = await tx.lead.findUnique({ where: { id: applied.leadId }, select: { orderId: true, customerStage: true, countsTowardOrder: true } });
      if (lead && lead.customerStage !== "NEW") throw conflict("The customer has already worked this lead, so it can't be taken back.");
      if (lead) {
        await tx.lead.delete({ where: { id: applied.leadId } });
        if (lead.orderId && lead.countsTowardOrder) {
          await tx.order.update({ where: { id: lead.orderId }, data: { deliveredCount: { decrement: 1 } } });
          // it may have filled the package, and the worker closed it since
          await returnLeadToPackage(tx, lead.orderId, actor.id);
        }
        // and the "new lead" notice it sent, if the customer hasn't opened it yet
        if (applied.deliveredTo) await tx.notification.deleteMany({ where: { userId: applied.deliveredTo, type: "LEAD_DELIVERED", readAt: null, payload: { path: ["leadId"], equals: applied.leadId } } });
      }
    }
    if (applied.jobId) await tx.jobRequest.deleteMany({ where: { id: applied.jobId, status: "PENDING" } });
    if (applied.dnc) await allowContact(tx, m.contactId, actor.id);
    await tx.message.update({ where: { id: messageId }, data: { needsReview: true, intent: before.intent ?? null } });
    if (m.campaignTargetId && before.targetStatus) await tx.campaignTarget.update({ where: { id: m.campaignTargetId }, data: { status: before.targetStatus } });
    // a listing made from this seller's ad stays: it is decided in Review
    if (m.prospectOutreachId && before.prospectStatus) await tx.prospectOutreach.updateMany({ where: { id: m.prospectOutreachId, status: { not: "CONVERTED" } }, data: { status: before.prospectStatus } });
    await audit(tx, { actorId: actor.id, action: "reply.undone", entity: "message", entityId: messageId, summary: "Undid a reply decision", ip: actor.ip });
  });
}
