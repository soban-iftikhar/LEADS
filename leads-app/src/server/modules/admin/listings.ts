import "server-only";
import type { IconName } from "@/components/ui/icons";
import type { ListingStatus, Prisma, ReviewDecision } from "@prisma/client";
import { listingRef, sizeText } from "@/features/buyer/format";
import { pageWindow, type ListParams, type ListResult, type PillTone, type RecordDetails, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { formatDay } from "@/lib/format";
import { FURNISHING } from "@/lib/listing-facts";
import { CATEGORY } from "@/lib/labels";
import { fitsForm, propertyType, typeFilter } from "@/lib/property-types";
import { orderFor } from "@/lib/sort";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { badInput, conflict, forbidden, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import { INT_MAX, days, filterWhere, has, oneOf, range, refSearch, when, yesNo, type FilterMap } from "./filters";
import { KIND_LABEL, can, type PanelKind } from "@/lib/access/modules";
import { notifyUser } from "@/server/modules/notifications/service";
import { reviewListing } from "./service";
import { ownerOf } from "@/server/modules/account/service";
import { mediaStore } from "@/server/integrations/media";
import { prepareMedia, safeFileName } from "@/server/modules/listings/uploads";
import { factsFor, type Facts } from "@/server/modules/listings/facts";
import { addPhoto, applyOwnerAction, createListing, deletePhoto, listingSlug, updateListing, type Owner } from "@/server/modules/listings/service";
import type { ListingCategory, SizeUnit } from "@/types/api";
import type { AdminActor } from "./guard";
import { startOfToday } from "./periods";
import { big, CUSTOMER, customerHas, customerName, onOff, startOfMonth, tabCounts } from "./lists";

/** Listings customers want leads for (ADMIN_BUILD 6.4): the review queue and the full list. */

export const LISTING_PILL: Record<ListingStatus, { label: string; tone: PillTone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  UNDER_REVIEW: { label: "Waiting", tone: "info" },
  NEEDS_INFO: { label: "Needs info", tone: "warn" },
  APPROVED: { label: "Live", tone: "ok" },
  REJECTED: { label: "Rejected", tone: "neutral" },
  PAUSED: { label: "Paused", tone: "warn" },
  SOLD: { label: "Sold", tone: "acc" },
  ARCHIVED: { label: "Removed by customer", tone: "neutral" },
};

/** URL value -> the statuses behind it. */
const APPROVAL = { live: "APPROVED", waiting: "UNDER_REVIEW", info: "NEEDS_INFO", paused: "PAUSED", sold: "SOLD", rejected: "REJECTED", removed: "ARCHIVED" } as const satisfies Record<string, ListingStatus>;

const FILTERS: FilterMap<Prisma.ListingWhereInput> = {
  approval: (v) => (Object.hasOwn(APPROVAL, v) ? { status: APPROVAL[v as keyof typeof APPROVAL] } : null),
  city: (v) => ({ region: { slug: v } }),
  area: (v) => ({ locality: { slug: v } }),
  sub: (v) => when(propertyType(v), typeFilter), // the same rule as the buyer site's counts
  customer: (v) => when(oneOf(v, ["OWNER", "AGENT", "AGENCY"]), (kind) => ({ customer: { kind } })),
  beds: (v) => when(range(`${v}~${v}`, INT_MAX), (bedrooms) => ({ bedrooms })),
  price: (v) => when(range(v), (pricePkr) => ({ pricePkr })),
  size: (v) => when(range(v), (sizeSqft) => ({ sizeSqft })),
  added: (v) => when(days(v), (createdAt) => ({ createdAt })),
  published: (v) => when(days(v), (publishedAt) => ({ publishedAt })),
  blocked: (v) => yesNo<Prisma.ListingWhereInput>(v, { blockedAt: { not: null } }, { blockedAt: null }),
};

const CATEGORY_TABS = Object.fromEntries(Object.keys(CATEGORY).map((c) => [c.toLowerCase(), c]));
const TABS = ["all", ...Object.keys(CATEGORY_TABS), "archived"];

/** `queue`: only listings waiting for review. */
const where = (p: ListParams, queue: boolean, tab = p.tab): Prisma.ListingWhereInput => ({
  AND: [
    archiveScope(tab),
    { status: queue ? "UNDER_REVIEW" : { not: "DRAFT" } },
    CATEGORY_TABS[tab] ? { category: CATEGORY_TABS[tab] } : {},
    ...filterWhere(p, FILTERS),
    p.q ? { OR: [{ title: has(p.q) }, { locality: { name: has(p.q) } }, { customer: customerHas(p.q) }, ...refSearch(p.q)] } : {},
  ],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.ListingOrderByWithRelationInput> = {
  title: (d) => ({ title: d }),
  type: (d) => ({ category: d }),
  area: (d) => ({ locality: { name: d } }),
  city: (d) => ({ region: { name: d } }),
  size: (d) => ({ sizeSqft: { sort: d, nulls: "last" } }),
  price: (d) => ({ pricePkr: { sort: d, nulls: "last" } }),
  customer: (d) => ({ customer: { customer: { displayName: d } } }),
  added: (d) => ({ createdAt: d }),
  published: (d) => ({ publishedAt: { sort: d, nulls: "last" } }),
  waiting: (d) => ({ updatedAt: d }),
  approval: (d) => ({ status: d }),
};

async function list(p: ListParams, queue: boolean, take?: number): Promise<ListResult> {
  const w = where(p, queue);
  const [rows, total, counts] = await Promise.all([
    prisma.listing.findMany({
      where: w,
      orderBy: orderFor(p.sort, SORTS, queue ? { updatedAt: "asc" } : { updatedAt: "desc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: {
        id: true,
        title: true,
        category: true,
        subType: true,
        pricePkr: true,
        sizeValue: true,
        sizeUnit: true,
        sizeSqft: true,
        bedrooms: true,
        bathrooms: true,
        description: true,
        ownerName: true,
        addressText: true,
        localityId: true,
        status: true,
        blockedAt: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        archivedAt: true,
        locality: { select: { name: true } },
        region: { select: { name: true } },
        customer: { select: { ...CUSTOMER.select, kind: true } },
        _count: { select: { leads: { where: notArchived() }, images: true } },
      },
    }),
    prisma.listing.count({ where: w }),
    tabCounts(TABS, (t) => prisma.listing.count({ where: where(p, queue, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: listingRef(r.id),
          title: r.title,
          type: r.subType ? `${CATEGORY[r.category] ?? r.category} · ${propertyType(r.subType)?.label ?? r.subType}` : (CATEGORY[r.category] ?? r.category),
          area: r.locality?.name ?? null,
          city: r.region.name,
          size: sizeText({ sizeValue: r.sizeValue === null ? null : Number(r.sizeValue), sizeUnit: r.sizeUnit, sizeSqft: r.sizeSqft === null ? null : Number(r.sizeSqft) }) || null,
          beds: r.bedrooms,
          baths: r.bathrooms,
          price: big(r.pricePkr),
          customer: customerName(r.customer),
          customerType: KIND_LABEL[r.customer.kind as PanelKind] ?? null,
          leads: r._count.leads,
          photos: r._count.images,
          added: formatDay(r.createdAt),
          published: formatDay(r.publishedAt),
          waiting: formatDay(r.updatedAt),
          approval: LISTING_PILL[r.status],
          status: r.blockedAt ? { label: "Blocked", tone: "warn" } : { label: "Active", tone: "ok" },
        },
        toggle: { on: !r.blockedAt, confirm: { title: "Block this listing?", text: "Buyers stop seeing it and no package can be bought for it until you set it to Active again.", label: "Block" } },
        action: r.status === "UNDER_REVIEW" ? {} : null,
        moves: listingMoves(r.status),
        values: {
          category: r.category,
          subType: r.subType ?? "",
          sizeValue: r.sizeValue === null ? "" : String(r.sizeValue),
          sizeUnit: r.sizeUnit,
          localityId: r.localityId ?? "",
          addressText: r.addressText ?? "",
          state: r.status,
          pricePkr: r.pricePkr === null ? "" : String(r.pricePkr),
          bedrooms: r.bedrooms === null ? "" : String(r.bedrooms),
          bathrooms: r.bathrooms === null ? "" : String(r.bathrooms),
          ownerName: r.ownerName ?? "",
          description: r.description ?? "",
        },
      }),
    ),
  };
}

export const listAllListings = (p: ListParams, take?: number) => list(p, false, take);
/** Review queue: waiting listings only, longest wait first. */
export const listReviewQueue = (p: ListParams, take?: number) => list(p, true, take);

const CATEGORY_ICON: Record<string, IconName> = { HOUSE: "house", PLOT: "plot", FLAT: "layers", COMMERCIAL: "bank" };
const CATEGORY_PLURAL: Record<string, string> = { HOUSE: "Houses", PLOT: "Plots", FLAT: "Flats", COMMERCIAL: "Commercial" };

/** The cards both listing screens start with: the total, then one per property type. */
async function byCategory(w: Prisma.ListingWhereInput, label: string): Promise<Pick<StatSet, "total" | "types">> {
  const rows = await prisma.listing.groupBy({ by: ["category"], where: w, _count: true });
  return {
    total: { label, value: rows.reduce((n, r) => n + r._count, 0), icon: "tiles" },
    types: Object.keys(CATEGORY).map((c) => ({ label: CATEGORY_PLURAL[c] ?? c, value: rows.find((r) => r.category === c)?._count ?? 0, icon: CATEGORY_ICON[c] ?? "house" })),
  };
}

export async function listingStats(): Promise<StatSet> {
  const base: Prisma.ListingWhereInput = { AND: [notArchived(), { status: { not: "DRAFT" } }] };
  const n = (w: Prisma.ListingWhereInput) => prisma.listing.count({ where: { AND: [base, w] } });
  const [head, on, blocked, month, withPackage, noLeads] = await Promise.all([
    byCategory(base, "Total listings"),
    n({ blockedAt: null }),
    n({ blockedAt: { not: null } }),
    n({ createdAt: { gte: startOfMonth() } }),
    n({ orders: { some: { status: "ACTIVE" } } }),
    n({ status: "APPROVED", leads: { none: {} } }),
  ]);
  return {
    ...head,
    ends: onOff(on, blocked),
    more: [
      { label: "Added this month", value: month, icon: "cal" },
      { label: "With an active package", value: withPackage, icon: "box", tone: "acc" },
      { label: "Live without a lead", value: noLeads, icon: "tray" },
    ],
  };
}

export async function reviewStats(): Promise<StatSet> {
  const base: Prisma.ListingWhereInput = { ...notArchived(), status: "UNDER_REVIEW" };
  const [head, today] = await Promise.all([byCategory(base, "Waiting for review"), prisma.listing.count({ where: { ...base, updatedAt: { gte: startOfToday() } } })]);
  return {
    ...head,
    ends: [
      { label: "Came today", value: today, icon: "clock", tone: "info" },
      { label: "Waiting since before today", value: Number(head.total.value) - today, icon: "alert", tone: "warn" },
    ],
  };
}

export async function listingDetails(id: string): Promise<RecordDetails> {
  const l = await prisma.listing.findUnique({
    where: { id },
    select: {
      addressText: true,
      description: true,
      ownerName: true,
      amenities: true,
      parkingSpaces: true,
      storeys: true,
      yearBuilt: true,
      floor: true,
      furnishing: true,
      approvedBy: true,
      possession: true,
      installments: true,
      rejectionReason: true,
      images: { orderBy: { position: "asc" }, select: { url: true } },
      documents: { select: { fileName: true } },
      reviews: { orderBy: { createdAt: "desc" }, take: 1, select: { note: true } },
    },
  });
  if (!l) throw notFound("We couldn't find that listing.");
  const yn = (v: boolean | null) => (v === null ? null : v ? "Yes" : "No");
  const lines: [string, string | null][] = [
    ["Address", l.addressText],
    ["Owner's name", l.ownerName],
    ["Parking", l.parkingSpaces === null ? null : String(l.parkingSpaces)],
    ["Storeys", l.storeys === null ? null : String(l.storeys)],
    ["Year built", l.yearBuilt === null ? null : String(l.yearBuilt)],
    ["Floor", l.floor === null ? null : String(l.floor)],
    ["Furnishing", l.furnishing && (FURNISHING[l.furnishing] ?? null)],
    ["Approved by", l.approvedBy],
    ["Possession", yn(l.possession)],
    ["Installments", yn(l.installments)],
    ["Amenities", l.amenities.join(", ") || null],
    ["Papers", l.documents.map((d) => d.fileName).join(", ") || null],
    ["Last review note", l.rejectionReason ?? l.reviews[0]?.note ?? null],
  ];
  return {
    lines: lines.filter((x): x is [string, string] => !!x[1]).map(([label, value]) => ({ label, value })),
    body: l.description ? { label: "Description", text: l.description } : undefined,
    images: l.images.map((i) => i.url),
  };
}

// ---------------------------------------------------------------- approval status by hand (DR-64)

const MOVE: Partial<Record<ListingStatus, StatusMove>> = {
  APPROVED: { value: "APPROVED", label: "Live", text: "Buyers can find it, and the customer is told." },
  UNDER_REVIEW: { value: "UNDER_REVIEW", label: "Waiting", text: "It leaves the buyer site and waits in the Review queue again. The customer is told." },
  NEEDS_INFO: { value: "NEEDS_INFO", label: "Needs info", text: "It leaves the buyer site until the customer sends it again.", ask: "What should the customer add?" },
  REJECTED: { value: "REJECTED", label: "Rejected", text: "It leaves the buyer site.", ask: "Why is it rejected? The customer reads this." },
  PAUSED: { value: "PAUSED", label: "Paused", text: "Buyers stop finding it until it is Live again." },
  SOLD: { value: "SOLD", label: "Sold", text: "Its packages end today, and leads we still owe are paid back as cashback. Setting it to Live again doesn't restart them." },
};
/** Not yet submitted, and removed by its owner: theirs alone. */
const THEIRS: ListingStatus[] = ["DRAFT", "ARCHIVED"];
const FROM: Partial<Record<ListingStatus, ListingStatus[]>> = { PAUSED: ["APPROVED"], SOLD: ["APPROVED", "PAUSED"] };

/** Where our team can set a listing from its status now. */
export const listingMoves = (now: ListingStatus): StatusMove[] =>
  THEIRS.includes(now) ? [] : (Object.keys(MOVE) as ListingStatus[]).filter((to) => to !== now && (FROM[to]?.includes(now) ?? true)).map((to) => MOVE[to]!);

const REVIEW: Partial<Record<ListingStatus, ReviewDecision>> = { APPROVED: "APPROVE", NEEDS_INFO: "NEED_INFO", REJECTED: "REJECT" };

/** The checks of a move, before anything is written. */
function checkedMove(actor: AdminActor, now: ListingStatus, to: string, note: string, field: string): StatusMove {
  const move = listingMoves(now).find((m) => m.value === to);
  if (!move) throw conflict(`A listing that is ${LISTING_PILL[now].label.toLowerCase()} can't be set to this.`);
  // pausing, resuming and selling are the owner's own actions; the rest is a review
  const ownersAction = to === "PAUSED" || to === "SOLD" || (to === "APPROVED" && now === "PAUSED");
  if (!ownersAction && !can(actor.grants, "listings", "approve")) throw forbidden();
  if (move.ask && note.length < 3) throw badInput({ [field]: "Write a short reason" });
  return move;
}

/** Sets a listing's approval by hand, with everything that status means: notices, cashback, the review log. */
export async function setListingState(actor: AdminActor, id: string, to: string, note: string): Promise<string> {
  const l = await listingOf(id);
  const move = checkedMove(actor, l.status, to, note, "note");
  const status = move.value as ListingStatus;
  const decision = REVIEW[status];
  if (status === "PAUSED" || status === "SOLD" || (status === "APPROVED" && l.status === "PAUSED")) {
    await applyOwnerAction(await ownerFor(l.customerId), id, status === "PAUSED" ? "pause" : status === "SOLD" ? "mark-sold" : "resume");
    await audit(prisma, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, before: { status: l.status }, after: { status }, summary: `Set ${l.title} to ${move.label}`, ip: actor.ip });
  } else if (decision) {
    await reviewListing(actor, id, decision, note || undefined, [l.status]);
  } else {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.listing.updateMany({ where: { id, status: l.status }, data: { status, soldAt: null } });
      if (!count) throw conflict("Someone changed this listing a moment ago. Reload the page and try again.");
      await tx.listingStatusEvent.create({ data: { listingId: id, status } });
      await notifyUser(tx, l.customerId, "LISTING_IN_REVIEW", { listingId: id, listingTitle: l.title, localityName: l.locality?.name ?? "" });
      await audit(tx, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, before: { status: l.status }, after: { status }, summary: `Set ${l.title} to ${move.label}`, ip: actor.ip });
    });
  }
  return `${l.title} set to ${move.label}`;
}

/** Active or Blocked: a blocked listing is off the buyer site. */
export async function setListingsActive(actor: AdminActor, ids: string[], on: boolean): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.listing.updateMany({ where: { id: { in: ids }, blockedAt: on ? { not: null } : null }, data: { blockedAt: on ? null : new Date() } });
    if (count) await audit(tx, { actorId: actor.id, action: on ? "listing.unblocked" : "listing.blocked", entity: "listing", entityId: ids.length === 1 ? ids[0] : null, after: { ids }, summary: `${on ? "Unblocked" : "Blocked"} ${count === 1 ? "a listing" : `${count} listings`}`, ip: actor.ip });
    return count;
  });
}

export type ListingInput = {
  id?: string;
  customerId?: string;
  category: ListingCategory;
  /** Property type (DR-57); empty for none. */
  subType?: string;
  sizeValue: string;
  sizeUnit: SizeUnit;
  localityId: string;
  pricePkr: number;
  addressText?: string;
  ownerName?: string;
  description?: string;
  /** Its approval status (listingMoves), and why when it needs a reason. */
  state?: string;
  stateNote?: string;
} & Partial<Facts>;

/** The customer behind a listing, for the customer's own listing service with our team's rights. */
async function ownerFor(customerId: string): Promise<Owner> {
  const u = await prisma.user.findFirst({ where: { id: customerId, kind: { in: ["OWNER", "AGENT", "AGENCY"] }, status: { not: "DELETED" } }, select: { id: true, kind: true, phoneVerifiedAt: true } });
  if (!u) throw badInput({ customerId: "Pick a customer" });
  return { ...ownerOf(u), staff: true };
}

async function listingOf(id: string) {
  const l = await prisma.listing.findUnique({ where: { id }, select: { customerId: true, title: true, status: true, pricePkr: true, locality: { select: { name: true } } } });
  if (!l) throw notFound("We couldn't find that listing.");
  return l;
}

/** Everything a customer can do with a listing, done for them. A new one waits in the review queue like any other. */
export async function saveListing(actor: AdminActor, input: ListingInput): Promise<void> {
  const { id, customerId, state, stateNote = "", category, subType, sizeValue, sizeUnit, localityId, pricePkr, addressText, ownerName, description, ...given } = input;
  const facts = { category, subType, sizeValue, sizeUnit, addressText, ownerName, description };
  const extras = factsFor(category, given);
  // checked before anything is written, so a mistake never leaves a half-made listing behind
  if (facts.subType && !fitsForm(facts.subType, facts.category)) throw badInput({ subType: "Pick a property type that fits the Type chosen" });
  const area = await prisma.locality.findFirst({ where: { id: localityId, archivedAt: null, region: { active: true } }, select: { regionId: true, name: true } });
  if (!area) throw badInput({ localityId: "Pick an area" });
  const patch = { ...facts, localityId, regionId: area.regionId, pricePkr: String(pricePkr) };

  if (!id) {
    const owner = await ownerFor(customerId ?? "");
    const { id: newId } = await createListing(owner, facts.category);
    try {
      const { title } = await updateListing(owner, newId, patch);
      await prisma.$transaction(async (tx) => {
        await tx.listing.update({ where: { id: newId }, data: { ...extras, status: "UNDER_REVIEW", slug: listingSlug(title, area.name) } });
        await tx.listingStatusEvent.create({ data: { listingId: newId, status: "UNDER_REVIEW" } });
        await audit(tx, { actorId: actor.id, action: "listing.created", entity: "listing", entityId: newId, after: { customerId: owner.id, pricePkr }, summary: `Added ${title}`, ip: actor.ip });
      });
    } catch (e) {
      // the empty draft goes too, so a failed add leaves nothing in the lists
      await prisma.$transaction([prisma.listingStatusEvent.deleteMany({ where: { listingId: newId } }), prisma.listing.delete({ where: { id: newId } })]).catch(() => {});
      throw e;
    }
    return;
  }

  const before = await listingOf(id);
  const owner = await ownerFor(before.customerId);
  // a note that isn't right is found before anything is saved
  const moving = state && state !== before.status ? checkedMove(actor, before.status, state, stateNote, "stateNote") : null;
  const { title } = await updateListing(owner, id, patch);
  await prisma.listing.update({ where: { id }, data: extras });
  await audit(prisma, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, before: { pricePkr: big(before.pricePkr) }, after: { pricePkr }, summary: `Edited ${title}`, ip: actor.ip });
  if (moving) await setListingState(actor, id, moving.value, stateNote);
}

/** The edit page's values. */
export async function listingForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.listing.findFirst({ where: { id, ...notArchived() } });
  if (!r) return null;
  const n = (v: { toString(): string } | null) => (v === null ? "" : String(v));
  const yn = (v: boolean | null) => (v === null ? "" : v ? "yes" : "no");
  return {
    ownerName: r.ownerName ?? "",
    state: r.status,
    stateNote: r.rejectionReason ?? "",
    category: r.category,
    subType: r.subType ?? "",
    pricePkr: n(r.pricePkr),
    sizeValue: n(r.sizeValue),
    sizeUnit: r.sizeUnit,
    localityId: r.localityId ?? "",
    addressText: r.addressText ?? "",
    bedrooms: n(r.bedrooms),
    bathrooms: n(r.bathrooms),
    parkingSpaces: n(r.parkingSpaces),
    storeys: n(r.storeys),
    floor: n(r.floor),
    totalFloors: n(r.totalFloors),
    yearBuilt: n(r.yearBuilt),
    furnishing: r.furnishing ?? "",
    approvedBy: r.approvedBy ?? "",
    possession: yn(r.possession),
    installments: yn(r.installments),
    isCorner: r.isCorner ? "yes" : "",
    isParkFacing: r.isParkFacing ? "yes" : "",
    isBoulevard: r.isBoulevard ? "yes" : "",
    description: r.description ?? "",
  };
}

// ---------------------------------------------------------------- photos

export type ListingPhoto = { id: string; url: string };

export const listingPhotos = (id: string): Promise<ListingPhoto[]> => prisma.listingImage.findMany({ where: { listingId: id }, orderBy: { position: "asc" }, select: { id: true, url: true } });

export async function addListingPhoto(actor: AdminActor, id: string, file: File): Promise<ListingPhoto> {
  const l = await listingOf(id);
  const { image } = await addPhoto(await ownerFor(l.customerId), id, file);
  await audit(prisma, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, summary: `Added a photo to ${l.title}`, ip: actor.ip });
  return image;
}

export async function removeListingPhoto(actor: AdminActor, id: string, photoId: string): Promise<void> {
  const l = await listingOf(id);
  await deletePhoto(await ownerFor(l.customerId), id, photoId);
  await audit(prisma, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, summary: `Removed a photo from ${l.title}`, ip: actor.ip });
}

// ---------------------------------------------------------------- videos and documents for buyers (DR-54)

const MAX_MEDIA = 10;
const MEDIA = { id: true, kind: true, title: true, url: true } satisfies Prisma.ListingMediaSelect;
export type ListingFile = Prisma.ListingMediaGetPayload<{ select: typeof MEDIA }>;

export const listingMedia = (id: string): Promise<ListingFile[]> => prisma.listingMedia.findMany({ where: { listingId: id }, orderBy: { createdAt: "asc" }, select: MEDIA });

const word = (kind: ListingFile["kind"]) => (kind === "VIDEO" ? "video" : "document");

export async function addListingMedia(actor: AdminActor, id: string, file: File): Promise<ListingFile> {
  const l = await listingOf(id);
  if ((await prisma.listingMedia.count({ where: { listingId: id } })) >= MAX_MEDIA) throw badInput({ file: `A listing can have up to ${MAX_MEDIA} videos and documents` });
  const { kind, data, ext } = await prepareMedia(file);
  const title = safeFileName(file.name).replace(/\.[^.]+$/, "") || word(kind);
  const store = await mediaStore();
  const stored = await store.putPublicFile(data, `listings/${id}`, `${word(kind)}${ext}`, kind === "VIDEO" ? "video" : "file");
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.listingMedia.create({ data: { listingId: id, kind, title, storedId: stored.id, url: stored.url }, select: MEDIA });
      await audit(tx, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, summary: `Added a ${word(kind)} to ${l.title}`, ip: actor.ip });
      return row;
    });
  } catch (e) {
    await store.remove(stored.id, kind === "VIDEO" ? "video" : "file").catch(() => {});
    throw e;
  }
}

export async function removeListingMedia(actor: AdminActor, id: string, mediaId: string): Promise<void> {
  const l = await listingOf(id);
  const m = await prisma.listingMedia.findFirst({ where: { id: mediaId, listingId: id } });
  if (!m) throw notFound("We couldn't find that file.");
  await prisma.$transaction(async (tx) => {
    await tx.listingMedia.delete({ where: { id: m.id } });
    await audit(tx, { actorId: actor.id, action: "listing.updated", entity: "listing", entityId: id, summary: `Removed a ${word(m.kind)} from ${l.title}`, ip: actor.ip });
  });
  await (await mediaStore()).remove(m.storedId, m.kind === "VIDEO" ? "video" : "file").catch((e) => console.warn("[media] could not remove file:", String(e).slice(0, 200)));
}

/** For the numbers per filter. */
export const countListings = (p: ListParams) => prisma.listing.count({ where: where(p, false) });
export const countReviewQueue = (p: ListParams) => prisma.listing.count({ where: where(p, true) });
