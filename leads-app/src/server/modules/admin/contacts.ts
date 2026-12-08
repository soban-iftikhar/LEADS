import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, type ListParams, type ListResult, type Row } from "@/lib/admin/resource";
import { maskPhone } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { normalizePhone, phoneHashOf, protectPhone, revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { archiveScope } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { setting } from "@/server/modules/settings/service";
import type { AdminActor } from "./guard";

/**
 * Contacts (ADMIN_BUILD 6.5): every phone number we know, buyers and sellers. Numbers are only
 * stored hashed and encrypted (CLAUDE.md rule 6): the list shows them masked, and searching by
 * number hashes what was typed.
 */

const isBuyer: Prisma.ContactWhereInput = { OR: [{ buyerProfile: { isNot: null } }, { campaignTargets: { some: {} } }, { firstSource: { in: ["BUYER_SIGNUP", "INQUIRY", "FORM"] } }] };

const TABS: Record<string, Prisma.ContactWhereInput> = {
  lead: { dnc: false, leads: { some: {} } },
  replied: { dnc: false, leads: { none: {} }, messages: { some: { direction: "IN" } } },
  invited: { dnc: false, leads: { none: {} }, messages: { none: { direction: "IN" } }, OR: [{ campaignTargets: { some: {} } }, { prospectOutreach: { some: {} } }] },
  dnc: { dnc: true },
};

function search(q: string): Prisma.ContactWhereInput {
  if (!q) return {};
  const phone = normalizePhone(q);
  return phone ? { phoneHash: phoneHashOf(phone) } : { name: { contains: q, mode: "insensitive" } };
}

const where = (p: ListParams, tab = p.tab): Prisma.ContactWhereInput => ({
  AND: [
    archiveScope(tab),
    TABS[tab] ?? {},
    p.filter === "buyer" ? isBuyer : p.filter === "seller" ? { NOT: isBuyer } : {},
    search(p.q),
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.ContactOrderByWithRelationInput> = {
  contact: (d) => ({ name: { sort: d, nulls: "last" } }),
};

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

export async function listContacts(p: ListParams, take?: number): Promise<ListResult> {
  const tabs = ["all", ...Object.keys(TABS), "archived"];
  const [rows, total, cap, ...counts] = await Promise.all([
    prisma.contact.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p.page, take),
      select: {
        id: true,
        name: true,
        phoneEnc: true,
        dnc: true,
        firstSource: true,
        archivedAt: true,
        buyerProfile: { select: { preferredAreas: true } },
        capCounters: { where: { periodStart: { gte: monthStart() } }, select: { listingsSent: true } },
        campaignTargets: { take: 1, orderBy: { createdAt: "desc" }, select: { campaign: { select: { listing: { select: { title: true } } } } } },
        masterListings: { take: 1, select: { title: true } },
        _count: { select: { leads: true, messages: { where: { direction: "IN" } }, campaignTargets: true, prospectOutreach: true } },
      },
    }),
    prisma.contact.count({ where: where(p) }),
    setting("outreach.buyer_monthly_cap"),
    ...tabs.map((t) => prisma.contact.count({ where: where(p, t) })),
  ]);
  const areaIds = [...new Set(rows.flatMap((r) => r.buyerProfile?.preferredAreas ?? []))];
  const areas = new Map((await prisma.locality.findMany({ where: { id: { in: areaIds } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
  return {
    total,
    counts: Object.fromEntries(tabs.map((t, i) => [t, counts[i]])),
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.phoneEnc);
      const buyer = !!r.buyerProfile || r._count.campaignTargets > 0 || ["BUYER_SIGNUP", "INQUIRY", "FORM"].includes(r.firstSource);
      const wants = r.buyerProfile?.preferredAreas.map((id) => areas.get(id)).filter(Boolean).join(", ");
      const asked = r.campaignTargets[0]?.campaign.listing.title;
      const sent = r.capCounters.reduce((a, c) => a + c.listingsSent, 0);
      return {
        id: r.id,
        archived: !!r.archivedAt,
        cells: {
          contact: { a: r.name ?? "No name", b: phone ? maskPhone(phone) : "number removed" },
          type: buyer ? { label: "Buyer", tone: "acc" } : { label: "Seller", tone: "neutral" },
          wants: buyer ? (wants ? `Areas: ${wants}` : asked ? `Asked about ${asked}` : null) : r.masterListings[0] ? `Selling ${r.masterListings[0].title}` : null,
          month: buyer ? `${sent} of ${cap}` : null,
          status: r.dnc
            ? { label: "Do not contact", tone: "warn" }
            : r._count.leads
              ? { label: "Lead", tone: "ok" }
              : r._count.messages
                ? { label: "Replied", tone: "info" }
                : r._count.campaignTargets || r._count.prospectOutreach
                  ? { label: "Invited", tone: "ok" }
                  : { label: "New", tone: "neutral" },
        },
        values: { name: r.name ?? "", status: r.dnc ? "dnc" : "ok" },
      };
    }),
  };
}

export type ContactInput = { id?: string; name: string; phone?: string; type?: "buyer" | "seller"; status: "ok" | "dnc" };

/** Add a contact (number stored hashed + encrypted) or rename one / change do-not-contact. */
export async function saveContact(actor: AdminActor, input: ContactInput): Promise<{ created: boolean }> {
  const dnc = input.status === "dnc";
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.contact.findUnique({ where: { id: input.id }, select: { name: true, dnc: true } });
      if (!before) throw notFound("We couldn't find that contact.");
      await tx.contact.update({
        where: { id: input.id },
        data: { name: input.name, ...(dnc !== before.dnc ? (dnc ? { dnc: true, dncReason: "ADMIN", dncAt: new Date() } : { dnc: false, dncReason: null, dncAt: null }) : {}) },
      });
      await audit(tx, { actorId: actor.id, action: "contact.updated", entity: "contact", entityId: input.id, before, after: { name: input.name, dnc }, summary: dnc && !before.dnc ? `Do not contact: ${input.name}` : `Edited contact ${input.name}`, ip: actor.ip });
      return { created: false };
    }
    const phone = normalizePhone(input.phone);
    if (!phone) throw badInput({ phone: "Enter a Pakistani mobile number, like 0300 1234567" });
    const stored = protectPhone(phone);
    if (await tx.contact.findUnique({ where: { phoneHash: stored.phoneHash }, select: { id: true } })) throw conflict("We already have this number.", { phone: "We already have this number." });
    const row = await tx.contact.create({ data: { ...stored, name: input.name, firstSource: input.type === "seller" ? "PORTAL_SELLER" : "INQUIRY", ...(dnc ? { dnc: true, dncReason: "ADMIN", dncAt: new Date() } : {}) } });
    // never the number itself in the log
    await audit(tx, { actorId: actor.id, action: "contact.created", entity: "contact", entityId: row.id, after: { name: input.name, type: input.type ?? "buyer" }, summary: `Added contact ${input.name}`, ip: actor.ip });
    return { created: true };
  });
}
