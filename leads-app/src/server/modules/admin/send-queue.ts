import "server-only";
import type { Prisma, TemplatePurpose } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type Row, type StatSet } from "@/lib/admin/resource";
import { formatPhone, formatStamp, toE164, waDigits } from "@/lib/format";
import { revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { ON_SITE } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { SENT } from "@/server/modules/messaging/rules";
import { has, oneOf, refSearch } from "./filters";
import type { AdminActor } from "./guard";
import { tabCounts } from "./lists";

/**
 * Send queue (SPEC_00 4.4, WhatsApp link mode): messages the outreach worker wrote and a person sends.
 * "Open WhatsApp" opens the person's own WhatsApp with the text filled in; "Mark sent" records it.
 * Replies they get on their phone are logged here and read by the classifier like any other reply.
 * The number is decrypted only for this screen (SPEC_00 4.3).
 */

export const KINDS = ["first", "answer", "follow_up", "invite", "live"] as const;
export type MessageKind = (typeof KINDS)[number];
const KIND_LABEL: Record<MessageKind, string> = { first: "First message", answer: "Answer", follow_up: "Follow-up", invite: "Seller invite", live: "Message to a seller" };
const SENT_DAYS = 14; // the Sent tab: wa.me messages of the last two weeks, for logging replies

/**
 * Unsent wa.me messages a person may send now: to someone who can still be messaged, and about a
 * live listing whose campaign is running (or of no campaign: seller invites). The worker's sender
 * uses the same rule (python-service leads/messaging/sender.py).
 */
export const toSend = {
  direction: "OUT",
  status: "PENDING_STAFF",
  contact: { dnc: false, archivedAt: null },
  OR: [{ campaignTargetId: null }, { campaignTarget: { campaign: { status: "RUNNING", archivedAt: null, listing: { ...ON_SITE, status: "APPROVED" } } } }],
} satisfies Prisma.MessageWhereInput;
const sentRecently = (): Prisma.MessageWhereInput => ({
  direction: "OUT",
  channel: "WA_LINK",
  status: { in: SENT },
  sentAt: { gte: new Date(Date.now() - SENT_DAYS * 86_400_000) },
});

const kindWhere = async (k: MessageKind): Promise<Prisma.MessageWhereInput> => {
  if (k === "invite") return { prospectOutreachId: { not: null }, templateId: { not: null } };
  if (k === "live") return { prospectOutreachId: { not: null }, templateId: null };
  if (k === "answer") return { prospectOutreachId: null, templateId: null };
  const purpose: TemplatePurpose = k === "follow_up" ? "FOLLOW_UP" : "BUYER_CAMPAIGN";
  const ids = (await prisma.messageTemplate.findMany({ where: { purpose }, select: { id: true } })).map((t) => t.id);
  return { prospectOutreachId: null, templateId: { in: ids } };
};

async function where(p: ListParams, tab = p.tab): Promise<Prisma.MessageWhereInput> {
  const k = oneOf(p.f.kind ?? "", KINDS);
  return {
    AND: [
      tab === "sent" ? sentRecently() : toSend,
      k ? await kindWhere(k) : {},
      p.q ? { OR: [{ body: has(p.q) }, { contact: { name: has(p.q) } }, ...refSearch(p.q)] } : {},
    ],
  };
}

type Purposes = Map<string, TemplatePurpose>;
const kindOf = (m: { prospectOutreachId: string | null; templateId: string | null }, purposes: Purposes): MessageKind =>
  m.prospectOutreachId ? (m.templateId ? "invite" : "live") : !m.templateId ? "answer" : purposes.get(m.templateId) === "FOLLOW_UP" ? "follow_up" : "first";

/** "https://wa.me/923001234567?text=…" from a stored 03XXXXXXXXX number. */
export const waLink = (local: string, text: string) => `https://wa.me/${waDigits(toE164(local))}?text=${encodeURIComponent(text)}`;

const STATUS: Record<string, { label: string; tone: PillTone }> = {
  PENDING_STAFF: { label: "To send", tone: "warn" },
  SENT: { label: "Sent", tone: "ok" },
  DELIVERED: { label: "Delivered", tone: "ok" },
  READ: { label: "Read", tone: "ok" },
};

export async function listSendQueue(p: ListParams, take?: number): Promise<ListResult> {
  const w = await where(p);
  const [rows, total, counts] = await Promise.all([
    prisma.message.findMany({
      where: w,
      orderBy: p.tab === "sent" ? [{ sentAt: "desc" }, { id: "asc" }] : [{ createdAt: "asc" }, { id: "asc" }],
      ...pageWindow(p, take),
      select: {
        id: true,
        body: true,
        status: true,
        createdAt: true,
        sentAt: true,
        templateId: true,
        prospectOutreachId: true,
        contact: { select: { name: true, phoneEnc: true } },
        campaignTarget: { select: { campaign: { select: { listing: { select: { title: true } } } } } },
        prospectOutreach: { select: { masterListing: { select: { title: true } } } },
      },
    }),
    prisma.message.count({ where: w }),
    tabCounts(["all", "sent"], async (t) => prisma.message.count({ where: await where(p, t) })),
  ]);
  const ids = [...new Set(rows.flatMap((r) => (r.templateId ? [r.templateId] : [])))];
  const purposes: Purposes = new Map((await prisma.messageTemplate.findMany({ where: { id: { in: ids } }, select: { id: true, purpose: true } })).map((t) => [t.id, t.purpose]));
  const now = new Date();
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.contact.phoneEnc);
      const waiting = r.status === "PENDING_STAFF";
      return {
        id: r.id,
        cells: {
          id: shortRef("MS", r.id),
          to: r.contact.name ?? "No name",
          phone: phone ? formatPhone(toE164(phone)) : "Number gone",
          about: r.campaignTarget?.campaign.listing.title ?? r.prospectOutreach?.masterListing.title ?? null,
          kind: KIND_LABEL[kindOf(r, purposes)],
          message: r.body,
          queued: formatStamp(r.createdAt.toISOString(), now),
          sent: r.sentAt ? formatStamp(r.sentAt.toISOString(), now) : null,
          status: STATUS[r.status] ?? { label: r.status, tone: "neutral" },
        },
        // a number that was purged: nothing to send
        action: waiting && phone ? {} : null,
        meta: { ...(waiting && phone ? { wa: waLink(phone, r.body) } : {}), ...(waiting ? {} : { reply: "1" }) },
      };
    }),
  };
}

export async function sendQueueStats(): Promise<StatSet> {
  const [waiting, invites, answers, sentToday, logged] = await Promise.all([
    prisma.message.count({ where: toSend }),
    prisma.message.count({ where: { ...toSend, prospectOutreachId: { not: null }, templateId: { not: null } } }),
    prisma.message.count({ where: { ...toSend, prospectOutreachId: null, templateId: null } }),
    prisma.message.count({ where: { direction: "OUT", channel: "WA_LINK", sentAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    prisma.message.count({ where: { direction: "IN", channel: "WA_LINK", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
  ]);
  return {
    total: { label: "To send", value: waiting, icon: "send" },
    types: [
      { label: "Seller invites", value: invites, icon: "users", tone: "info" },
      { label: "Answers", value: answers, icon: "chat", tone: "acc" },
    ],
    ends: [
      { label: "Sent in 24 hours", value: sentToday, icon: "check", tone: "ok" },
      { label: "Replies logged this week", value: logged, icon: "inbox", tone: "info" },
    ],
  };
}

/** "Mark sent": the person sent these from their own WhatsApp. */
export async function markSent(actor: AdminActor, ids: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.message.findMany({ where: { id: { in: ids }, ...toSend }, select: { id: true, campaignTargetId: true, prospectOutreachId: true } });
    if (!rows.length) return 0;
    const now = new Date();
    await tx.message.updateMany({ where: { id: { in: rows.map((r) => r.id) }, status: "PENDING_STAFF" }, data: { status: "SENT", sentAt: now, sentByUserId: actor.id } });
    const targets = rows.flatMap((r) => (r.campaignTargetId ? [r.campaignTargetId] : []));
    const prospects = rows.flatMap((r) => (r.prospectOutreachId ? [r.prospectOutreachId] : []));
    if (targets.length) await tx.campaignTarget.updateMany({ where: { id: { in: targets }, status: "QUEUED" }, data: { status: "SENT" } });
    if (prospects.length) await tx.prospectOutreach.updateMany({ where: { id: { in: prospects }, status: "SELECTED" }, data: { status: "CONTACTED" } });
    await audit(tx, { actorId: actor.id, action: "message.sent", entity: "message", entityId: rows.length === 1 ? rows[0]!.id : null, after: { ids: rows.map((r) => r.id) }, summary: `Sent ${rows.length === 1 ? "a WhatsApp message" : `${rows.length} WhatsApp messages`} by hand`, ip: actor.ip });
    return rows.length;
  });
}

export const REPLY_MAX = 2000;

/** "Log reply": what the person answered on the phone, stored and read by the classifier. */
export async function logReply(actor: AdminActor, messageId: string, text: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const m = await tx.message.findFirst({ where: { id: messageId, ...sentRecently() }, select: { id: true, contactId: true, campaignTargetId: true, prospectOutreachId: true, contact: { select: { name: true } } } });
    if (!m) throw notFound("That message isn't in the Sent list any more.");
    const body = text.trim().slice(0, REPLY_MAX);
    if (!body) throw conflict("Paste what they replied.");
    const reply = await tx.message.create({ data: { contactId: m.contactId, direction: "IN", channel: "WA_LINK", body, status: "RECEIVED", campaignTargetId: m.campaignTargetId, prospectOutreachId: m.prospectOutreachId } });
    await tx.jobRequest.create({ data: { type: "CLASSIFY_MESSAGE", payload: { messageId: reply.id }, requestedById: actor.id, dedupeKey: `classify:${reply.id}` } });
    await audit(tx, { actorId: actor.id, action: "message.reply_logged", entity: "message", entityId: reply.id, summary: `Logged a WhatsApp reply from ${m.contact.name ?? "a contact"}`, ip: actor.ip });
  });
}

/** For the numbers per filter. */
export const countSendQueue = async (p: ListParams) => prisma.message.count({ where: await where(p) });

export const kindOptions = () => KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }));
