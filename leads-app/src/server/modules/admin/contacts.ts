import "server-only";
import type { ContactSource, DncReason, Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDay, maskPhone } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { normalizePhone, phoneHashOf, protectPhone, revealPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { SENT } from "@/server/modules/messaging/rules";
import { allowContact, stopContact } from "@/server/modules/messaging/stop";
import { setting } from "@/server/modules/settings/service";
import { days, filterWhere, has, oneOf, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { onOff, startOfMonth, tabCounts } from "./lists";

/**
 * Contacts (ADMIN_BUILD 6.5): every phone number we know, buyers and sellers. Numbers are only
 * stored hashed and encrypted (project rule 6): the list shows them masked, and searching by
 * number hashes what was typed.
 */

const isBuyer: Prisma.ContactWhereInput = { OR: [{ buyerProfile: { isNot: null } }, { campaignTargets: { some: {} } }, { firstSource: { in: ["BUYER_SIGNUP", "INQUIRY", "FORM"] } }] };

const wentOut = { direction: "OUT", status: { in: SENT } } satisfies Prisma.MessageWhereInput;

const TABS: Record<string, Prisma.ContactWhereInput> = {
  lead: { dnc: false, leads: { some: {} } },
  replied: { dnc: false, leads: { none: {} }, messages: { some: { direction: "IN" } } },
  invited: { dnc: false, leads: { none: {} }, messages: { none: { direction: "IN" }, some: wentOut } },
  dnc: { dnc: true },
};

const SOURCE: Record<ContactSource, string> = { PORTAL_SELLER: "Property portal", BUYER_SIGNUP: "Buyer site", FORM: "Property form", INQUIRY: "Enquiry" };
const DNC: Record<DncReason, string> = { STOP_REQUEST: "Asked us to stop", ANGRY_REPLY: "Angry reply", ADMIN: "Set by staff", COMPLAINT: "Complained" };

const FILTERS: FilterMap<Prisma.ContactWhereInput> = {
  type: (v) => yesNo<Prisma.ContactWhereInput>(v === "buyer" ? "yes" : v === "seller" ? "no" : "", isBuyer, { NOT: isBuyer }),
  source: (v) => when(oneOf(v, Object.keys(SOURCE) as ContactSource[]), (firstSource) => ({ firstSource })),
  dnc: (v) => yesNo<Prisma.ContactWhereInput>(v, { dnc: false }, { dnc: true }),
  added: (v) => when(days(v), (createdAt) => ({ createdAt })),
};

function search(q: string): Prisma.ContactWhereInput {
  if (!q) return {};
  const phone = normalizePhone(q);
  return phone ? { phoneHash: phoneHashOf(phone) } : { OR: [{ name: has(q) }, ...refSearch(q)] };
}

const where = (p: ListParams, tab = p.tab): Prisma.ContactWhereInput => ({ AND: [archiveScope(tab), TABS[tab] ?? {}, ...filterWhere(p, FILTERS), search(p.q)] });

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.ContactOrderByWithRelationInput> = {
  name: (d) => ({ name: { sort: d, nulls: "last" } }),
  source: (d) => ({ firstSource: d }),
  leads: (d) => ({ leads: { _count: d } }),
  added: (d) => ({ createdAt: d }),
  status: (d) => ({ dnc: d }),
};

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

export async function listContacts(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, cap, counts] = await Promise.all([
    prisma.contact.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { createdAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        name: true,
        phoneEnc: true,
        dnc: true,
        dncReason: true,
        firstSource: true,
        createdAt: true,
        archivedAt: true,
        buyerProfile: { select: { preferredAreas: true } },
        capCounters: { where: { periodStart: { gte: monthStart() } }, select: { listingsSent: true } },
        campaignTargets: { take: 1, orderBy: { createdAt: "desc" }, select: { campaign: { select: { listing: { select: { title: true } } } } } },
        masterListings: { take: 1, select: { title: true } },
        messages: { where: wentOut, take: 1, select: { id: true } },
        _count: { select: { leads: true, messages: { where: { direction: "IN" } }, campaignTargets: true, masterListings: true } },
      },
    }),
    prisma.contact.count({ where: where(p) }),
    setting("outreach.buyer_monthly_cap"),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.contact.count({ where: where(p, t) })),
  ]);
  const areaIds = [...new Set(rows.flatMap((r) => r.buyerProfile?.preferredAreas ?? []))];
  const areas = new Map((await prisma.locality.findMany({ where: { id: { in: areaIds } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const phone = revealPhone(r.phoneEnc);
      const buyer = !!r.buyerProfile || r._count.campaignTargets > 0 || ["BUYER_SIGNUP", "INQUIRY", "FORM"].includes(r.firstSource);
      const sent = r.capCounters.reduce((a, c) => a + c.listingsSent, 0);
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("CT", r.id),
          name: r.name ?? "No name",
          phone: phone ? maskPhone(phone) : "Removed",
          type: buyer ? { label: "Buyer", tone: "acc" } : { label: "Seller", tone: "neutral" },
          source: SOURCE[r.firstSource],
          areas: r.buyerProfile?.preferredAreas.map((id) => areas.get(id)).filter(Boolean).join(", ") || null,
          asked: r.campaignTargets[0]?.campaign.listing.title ?? null,
          selling: r.masterListings[0]?.title ?? null,
          properties: r._count.masterListings,
          month: buyer ? { value: sent, max: cap } : null,
          replies: r._count.messages,
          leads: r._count.leads,
          added: formatDay(r.createdAt),
          stage: r._count.leads
            ? { label: "Lead", tone: "ok" }
            : r._count.messages
              ? { label: "Replied", tone: "info" }
              : r.messages.length
                ? { label: "Invited", tone: "acc" }
                : { label: "New", tone: "neutral" },
          why: r.dncReason ? DNC[r.dncReason] : null,
          status: r.dnc ? { label: "Do not contact", tone: "warn" } : { label: "Can message", tone: "ok" },
        },
        toggle: { on: !r.dnc, confirm: { title: "Stop messaging this person?", text: "No campaign or invite will reach them until you allow it again.", label: "Stop messaging" } },
        values: { name: r.name ?? "", status: r.dnc ? "dnc" : "ok" },
      };
    }),
  };
}

export async function contactStats(): Promise<StatSet> {
  const n = (w: Prisma.ContactWhereInput) => prisma.contact.count({ where: { AND: [notArchived(), w] } });
  const [all, buyers, dnc, leads, replied, invited, month, gone] = await Promise.all([n({}), n(isBuyer), n({ dnc: true }), n(TABS.lead!), n(TABS.replied!), n(TABS.invited!), n({ createdAt: { gte: startOfMonth() } }), n({ phoneEnc: null })]);
  return {
    total: { label: "Total contacts", value: all, icon: "people" },
    types: [
      { label: "Buyers", value: buyers, icon: "user", tone: "acc" },
      { label: "Sellers", value: all - buyers, icon: "house" },
    ],
    ends: onOff(all - dnc, dnc, "Can message", "Do not contact"),
    more: [
      { label: "Became leads", value: leads, icon: "tray", tone: "ok" },
      { label: "Replied", value: replied, icon: "chat", tone: "info" },
      { label: "Invited, no reply yet", value: invited, icon: "send" },
      { label: "Added this month", value: month, icon: "cal" },
      { label: "Number removed", value: gone, icon: "phone" },
    ],
  };
}

/** Up to BULK_MAX people at once, a few statements each. */
const BULK_TX = { timeout: 60_000 };

/** Can message / Do not contact. Every send checks this first. */
export async function setContactsAllowed(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.contact.findMany({ where: { id: { in: ids }, dnc: on }, select: { id: true } });
    for (const { id } of rows) await (on ? allowContact(tx, id, actor.id) : stopContact(tx, id, "ADMIN"));
    const count = rows.length;
    if (count) await audit(tx, { actorId: actor.id, action: "contact.updated", entity: "contact", entityId: ids.length === 1 ? ids[0] : null, after: { ids, dnc: !on }, summary: `${on ? "Can message again" : "Do not contact"}: ${count === 1 ? "a contact" : `${count} contacts`}`, ip: actor.ip });
    return count;
  }, BULK_TX);
}

export type ContactInput = { id?: string; name: string; phone?: string; type?: "buyer" | "seller"; status: "ok" | "dnc" };

/** Add a contact (number stored hashed + encrypted) or rename one / change do-not-contact. */
export async function saveContact(actor: AdminActor, input: ContactInput): Promise<{ created: boolean }> {
  const dnc = input.status === "dnc";
  return prisma.$transaction(async (tx) => {
    if (input.id) {
      const before = await tx.contact.findUnique({ where: { id: input.id }, select: { name: true, dnc: true } });
      if (!before) throw notFound("We couldn't find that contact.");
      await tx.contact.update({ where: { id: input.id }, data: { name: input.name } });
      if (dnc !== before.dnc) await (dnc ? stopContact(tx, input.id, "ADMIN") : allowContact(tx, input.id, actor.id));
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

/** For the numbers per filter. */
export const countContacts = (p: ListParams) => prisma.contact.count({ where: where(p) });

/** The edit page's values. The number itself can't be changed, so it isn't sent. */
export async function contactForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.contact.findFirst({ where: { id, ...notArchived() }, select: { name: true, dnc: true } });
  return r && { name: r.name ?? "", status: r.dnc ? "dnc" : "ok" };
}
