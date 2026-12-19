import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { hashIp } from "@/server/http/client-ip";

/**
 * Audit trail (SPEC_02 5.13) in `ops.audit_log`. Records who did what to which row. Never pass
 * passwords, codes, tokens, phone numbers or raw IPs in `before`/`after`.
 */
export type AuditAction =
  | "auth.admin_login"
  | "auth.admin_login_failed"
  | "listing.reviewed"
  | "listing.created"
  | "listing.updated"
  | "listing.blocked"
  | "listing.unblocked"
  | "lead.created"
  | "lead.updated"
  | "order.created"
  | "order.updated"
  | "payment.confirmed"
  | "payment.updated"
  | "payment.recorded"
  | "cashback.paid"
  | "user.suspended"
  | "user.unsuspended"
  | "admin.created"
  | "record.archived"
  | "record.restored"
  | "prospect.invited"
  | "prospect.converted"
  | "prospect.updated"
  | "prospect.form_sent"
  | "prospect.form_filled"
  | "user.claimed"
  | "area.created"
  | "area.updated"
  | "campaign.started"
  | "campaign.updated"
  | "campaign.paused"
  | "campaign.resumed"
  | "message.sent"
  | "message.reply_logged"
  | "reply.decided"
  | "duplicate.decided"
  | "duplicate.undone"
  | "reply.undone"
  | "template.created"
  | "template.updated"
  | "contact.created"
  | "contact.updated"
  | "report.upheld"
  | "report.rejected"
  | "buyer.created"
  | "buyer.updated"
  | "buyer.deleted"
  | "visit.updated"
  | "visit.deleted"
  | "crawl.requested"
  | "source.updated"
  | "schedule.created"
  | "schedule.updated"
  | "settings.updated"
  | "package.created"
  | "package.updated"
  | "apikey.replaced"
  | "apikey.updated"
  | "apikey.tested"
  | "blog.created"
  | "blog.updated"
  | "support.closed"
  | "support.reopened"
  | "support.deleted"
  | "user.created"
  | "user.updated"
  | "user.approved"
  | "user.rejected"
  | "user.deleted"
  | "user.permissions"
  | "error.fixed";

export async function audit(
  db: Prisma.TransactionClient,
  entry: {
    actorId: string | null;
    action: AuditAction;
    entity: string;
    entityId?: string | null;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
    /** One readable line for the activity log. */
    summary?: string;
    ip?: string;
  },
): Promise<void> {
  await db.auditLog.create({
    data: { actorUserId: entry.actorId, action: entry.action, entity: entry.entity, entityId: entry.entityId ?? null, before: entry.before, after: entry.after, summary: entry.summary ?? null, ipHash: hashIp(entry.ip) },
  });
}

export const auditStandalone = (entry: Parameters<typeof audit>[1]) => audit(prisma, entry);
