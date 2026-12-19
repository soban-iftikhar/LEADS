import "server-only";
import type { IconName } from "@/components/ui/icons";
import type { Prisma, ProspectStatus } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { MARLA_SQFT } from "@/lib/admin/market";
import { formatDay } from "@/lib/format";
import { byLabel } from "@/lib/options";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { INT_MAX, days, filterWhere, has, range, refSearch, when, yesNo, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { portalFilter } from "./options";
import { canMakeListing } from "./prospect-listing";
import { tabCounts, weekAgo, yesNoPill } from "./lists";

/**
 * Property selection (ADMIN_BUILD 6.3): scraped sale listings ranked for outreach to their
 * sellers. "Invite" starts prospect outreach (PRS-1): a prospect_outreach row and a job for the
 * messaging worker. A property without a known seller number can't be invited. Once the seller
 * says yes, "Make listing" puts their ad on LEADS (DR-59, prospect-listing.ts).
 */

const FILTERS: FilterMap<Prisma.MasterListingWhereInput> = {
  portal: (v) => ({ platform: v }),
  city: (v) => ({ region: { slug: v } }),
  area: (v) => ({ localityRef: { slug: v } }),
  type: (v) => ({ category: v }),
  seller: (v) => yesNo<Prisma.MasterListingWhereInput>(v === "agency" ? "yes" : v === "owner" ? "no" : "", { isAgency: true }, { NOT: { isAgency: true } }),
  number: (v) => yesNo<Prisma.MasterListingWhereInput>(v, { contactId: { not: null } }, { contactId: null }),
  beds: (v) => when(range(`${v}~${v}`, INT_MAX), (bedrooms) => ({ bedrooms })),
  price: (v) => when(range(v), (pricePkr) => ({ pricePkr })),
  size: (v) => when(range(v), (sizeSqft) => ({ sizeSqft })),
  listed: (v) => when(days(v), (listedAt) => ({ listedAt })),
};

const TABS: Record<string, Prisma.MasterListingWhereInput> = {
  new: { prospectOutreach: null },
  invited: { prospectOutreach: { isNot: null } },
  interested: { prospectOutreach: { is: { status: "INTERESTED" } } },
  listed: { prospectOutreach: { is: { status: "CONVERTED" } } },
};
const byTab = (tab: string): Prisma.MasterListingWhereInput => TABS[tab] ?? {};

/** Where the seller is after our invite. */
const PROSPECT: Record<ProspectStatus, { label: string; tone: PillTone }> = {
  SELECTED: { label: "Invited", tone: "info" },
  CONTACTED: { label: "Message sent", tone: "info" },
  REPLIED: { label: "Replied", tone: "warn" },
  INTERESTED: { label: "Said yes", tone: "ok" },
  FORM_SENT: { label: "Form sent", tone: "info" },
  CONVERTED: { label: "Listed", tone: "acc" },
  DECLINED: { label: "Said no", tone: "neutral" },
  STOPPED: { label: "Stopped", tone: "neutral" },
  NO_REPLY: { label: "No reply", tone: "neutral" },
};

const where = (p: ListParams, tab = p.tab): Prisma.MasterListingWhereInput => ({
  AND: [
    archiveScope(tab),
    { status: "active", purpose: "sale" },
    byTab(tab),
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ title: has(p.q) }, { locality: has(p.q) }, { sellerName: has(p.q) }, { agencyName: has(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.MasterListingOrderByWithRelationInput> = {
  title: (d) => ({ title: d }),
  portal: (d) => ({ platform: d }),
  type: (d) => ({ category: d }),
  area: (d) => ({ locality: d }),
  size: (d) => ({ sizeSqft: d }),
  price: (d) => ({ pricePkr: d }),
  vs: (d) => ({ score: { priceDeviationPct: d } }),
  score: (d) => ({ score: { rankScore: d } }),
  listed: (d) => ({ listedAt: d }),
};

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
/** "residential_plot" -> "Residential plot". */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replaceAll("_", " ");
/** Portal names as the config has them ("OLX"), by slug. */
const portalNames = async () => new Map((await portalFilter()).map((p) => [p.value, p.label]));

export async function listSelection(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts, portals] = await Promise.all([
    prisma.masterListing.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { score: { rankScore: "desc" } }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        title: true,
        platform: true,
        category: true,
        city: true,
        locality: true,
        pricePkr: true,
        sizeSqft: true,
        bedrooms: true,
        bathrooms: true,
        sellerName: true,
        agencyName: true,
        isAgency: true,
        contactId: true,
        listedAt: true,
        archivedAt: true,
        score: { select: { rankScore: true, priceDeviationPct: true } },
        prospectOutreach: { select: { id: true, status: true, createdAt: true } },
      },
    }),
    prisma.masterListing.count({ where: where(p) }),
    tabCounts(["all", ...Object.keys(TABS), "archived"], (t) => prisma.masterListing.count({ where: where(p, t) })),
    portalNames(),
  ]);
  return {
    total,
    counts,
    rows: rows.map((r): Row => {
      const invited = r.prospectOutreach;
      const marla = Number(r.sizeSqft) / MARLA_SQFT;
      return {
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("PR", r.id),
          title: r.title,
          portal: portals.get(r.platform) ?? cap(r.platform),
          type: cap(r.category),
          area: r.locality,
          city: cap(r.city),
          size: marla ? `${marla.toFixed(marla < 10 && marla % 1 ? 1 : 0)} Marla` : null,
          beds: r.bedrooms,
          baths: r.bathrooms,
          price: Number(r.pricePkr),
          vs: r.score?.priceDeviationPct == null ? null : pct(Number(r.score.priceDeviationPct)),
          score: r.score ? Math.round(Number(r.score.rankScore) * 100) : null,
          seller: r.sellerName ?? r.agencyName,
          sellerType: r.isAgency ? "Agency" : "Owner",
          number: yesNoPill(!!r.contactId),
          listed: formatDay(r.listedAt),
          invitedOn: formatDay(invited?.createdAt),
          status: invited ? PROSPECT[invited.status] : { label: "New", tone: "info" },
        },
        action: invited ? null : {},
        moves: invited ? sellerMoves(invited.status) : undefined,
        meta: invited && canMakeListing(invited.status) ? { prospect: invited.id } : undefined,
      };
    }),
  };
}

const TYPE_ICON: Record<string, IconName> = { house: "house", plot: "plot", flat: "layers", commercial: "bank" };

export async function selectionStats(): Promise<StatSet> {
  const live = { ...notArchived(), status: "active", purpose: "sale" } satisfies Prisma.MasterListingWhereInput;
  const n = (w: Prisma.MasterListingWhereInput) => prisma.masterListing.count({ where: { ...live, ...w } });
  const [types, toInvite, invited, ready, week, avg, cheap, converted] = await Promise.all([
    prisma.masterListing.groupBy({ by: ["category"], where: live, _count: true, orderBy: { category: "asc" } }),
    n({ prospectOutreach: null }),
    n({ prospectOutreach: { isNot: null } }),
    n({ prospectOutreach: null, contactId: { not: null } }),
    prisma.prospectOutreach.count({ where: { createdAt: { gte: weekAgo() } } }),
    prisma.listingScore.aggregate({ where: { masterListing: live }, _avg: { rankScore: true } }),
    n({ score: { priceDeviationPct: { lt: 0 } } }),
    prisma.prospectOutreach.count({ where: { status: "CONVERTED" } }),
  ]);
  return {
    total: { label: "Total properties", value: toInvite + invited, icon: "tiles" },
    types: types.map((t) => ({ label: cap(t.category), value: t._count, icon: TYPE_ICON[t.category.toLowerCase()] ?? "tag" })),
    ends: [
      { label: "To invite", value: toInvite, icon: "clock", tone: "info" },
      { label: "Invited", value: invited, icon: "send", tone: "ok" },
    ],
    more: [
      { label: "Ready (number known)", value: ready, icon: "phone", tone: "ok" },
      { label: "Invited this week", value: week, icon: "cal" },
      { label: "Average score", value: avg._avg.rankScore === null ? "—" : Math.round(Number(avg._avg.rankScore) * 100), icon: "star" },
      { label: "Below the usual price", value: cheap, icon: "trend" },
      { label: "Became customers", value: converted, icon: "check", tone: "ok" },
    ],
  };
}

export async function selectionDetails(id: string): Promise<RecordDetails> {
  const l = await prisma.masterListing.findUnique({ where: { id }, select: { url: true, platform: true, locationText: true, agencyName: true, amenities: true, description: true, imageUrls: true, firstSeenAt: true, lastSeenAt: true } });
  if (!l) throw notFound("We couldn't find that property.");
  const lines: [string, string | null][] = [
    ["Address on the portal", l.locationText],
    ["Agency", l.agencyName],
    ["Amenities", l.amenities.join(", ") || null],
    ["First seen", formatDay(l.firstSeenAt)],
    ["Last seen", formatDay(l.lastSeenAt)],
  ];
  return {
    lines: lines.filter((x): x is [string, string] => !!x[1]).map(([label, value]) => ({ label, value })),
    body: l.description ? { label: "Description", text: l.description } : undefined,
    images: l.imageUrls.slice(0, 12),
    link: /^https:\/\//.test(l.url) ? { label: `Open on ${(await portalNames()).get(l.platform) ?? cap(l.platform)}`, href: l.url } : undefined,
  };
}

/** Property types the crawl has found, for the filter. */
export async function scrapedTypes() {
  const rows = await prisma.masterListing.findMany({ where: { purpose: "sale" }, distinct: ["category"], select: { category: true } });
  return byLabel(rows.map((r) => ({ value: r.category, label: cap(r.category) })));
}

/** Our message to them is waiting to go or unanswered. */
const PENDING_INVITE: ProspectStatus[] = ["SELECTED", "CONTACTED"];

/**
 * Invite the sellers of the picked properties. A seller gets one invite at a time, however many ads
 * they have (DR-62); someone who asked us to stop gets none. Returns how many were invited and skipped.
 */
export async function inviteSellers(actor: AdminActor, ids: string[]): Promise<{ invited: number; noNumber: number; stopped: number; waiting: number }> {
  const picked = await prisma.masterListing.findMany({
    where: { id: { in: ids }, ...notArchived(), prospectOutreach: null },
    orderBy: { score: { rankScore: "desc" } },
    select: { id: true, contactId: true, title: true, contact: { select: { dnc: true, archivedAt: true, prospectOutreach: { where: { status: { in: PENDING_INVITE } }, take: 1, select: { id: true } } } } },
  });
  const skipped = { noNumber: 0, stopped: 0, waiting: 0 };
  const taken = new Set<string>();
  const withNumber: { id: string; contactId: string; title: string }[] = [];
  for (const { id, contactId, title, contact } of picked) {
    if (!contactId || !contact) skipped.noNumber++;
    else if (contact.dnc || contact.archivedAt) skipped.stopped++;
    else if (contact.prospectOutreach.length || taken.has(contactId)) skipped.waiting++;
    else {
      taken.add(contactId);
      withNumber.push({ id, contactId, title });
    }
  }
  await prisma.$transaction(async (tx) => {
    for (const p of withNumber) {
      const po = await tx.prospectOutreach.create({ data: { masterListingId: p.id, contactId: p.contactId, selectedById: actor.id } });
      await tx.jobRequest.create({ data: { type: "PROSPECT_START", payload: { prospectOutreachId: po.id }, requestedById: actor.id, dedupeKey: `prospect:${po.id}` } });
    }
    if (withNumber.length)
      await audit(tx, {
        actorId: actor.id,
        action: "prospect.invited",
        entity: "masterListing",
        entityId: withNumber.length === 1 ? withNumber[0].id : null,
        after: { ids: withNumber.map((p) => p.id) },
        summary: withNumber.length === 1 ? `Invited the seller of ${withNumber[0].title}` : `Invited ${withNumber.length} sellers`,
        ip: actor.ip,
      });
  });
  return { invited: withNumber.length, ...skipped };
}

// ---------------------------------------------------------------- status by hand (DR-64)

/** What our team can learn on a call or in their own WhatsApp. Listed comes from Make listing, Stopped from Contacts. */
const BY_HAND: ProspectStatus[] = ["CONTACTED", "REPLIED", "INTERESTED", "DECLINED", "NO_REPLY"];
const FINAL: ProspectStatus[] = ["CONVERTED", "STOPPED"];

const sellerMoves = (now: ProspectStatus): StatusMove[] =>
  FINAL.includes(now)
    ? []
    : BY_HAND.filter((s) => s !== now).map((value) => ({ value, label: PROSPECT[value].label, ...(now === "SELECTED" ? { text: "Our invite hasn't gone out yet, so it is taken back." } : {}) }));

/** Where an invited seller is, set by a person. `id` is the property's. */
export async function setSellerState(actor: AdminActor, id: string, to: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const p = await tx.prospectOutreach.findUnique({ where: { masterListingId: id }, select: { id: true, status: true, masterListing: { select: { title: true } } } });
    if (!p) throw notFound("This property's seller isn't invited yet.");
    const move = sellerMoves(p.status).find((m) => m.value === to);
    if (!move) throw conflict(p.status === "CONVERTED" ? "This seller's listing is already made." : "This seller can't be set to that from where they are now.");
    const status = move.value as ProspectStatus;
    const { count } = await tx.prospectOutreach.updateMany({ where: { id: p.id, status: p.status }, data: { status } });
    if (!count) throw conflict("Someone changed this seller a moment ago. Reload the page and try again.");
    // an invite nobody sent yet would only confuse someone we already spoke to
    if (p.status === "SELECTED" || status === "DECLINED") await tx.message.deleteMany({ where: { prospectOutreachId: p.id, direction: "OUT", status: { in: ["QUEUED", "PENDING_STAFF"] } } });
    await audit(tx, { actorId: actor.id, action: "prospect.updated", entity: "masterListing", entityId: id, before: { status: p.status }, after: { status }, summary: `Seller of ${p.masterListing.title} set to ${move.label}`, ip: actor.ip });
    return `Seller set to ${move.label}`;
  });
}

/** For the numbers per filter. */
export const countSelection = (p: ListParams) => prisma.masterListing.count({ where: where(p) });
