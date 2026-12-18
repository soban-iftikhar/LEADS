import "server-only";
import { prisma } from "@/server/db";
import { conflict, notFound } from "@/server/http/errors";
import { audit } from "@/server/modules/audit/service";
import type { AdminActor } from "./guard";

/**
 * Module 4, human side. The detector (python-service/leads/dedup) merges ads it is sure about and
 * leaves the rest here. A person says SAME or DIFFERENT; the next run obeys that for good, and the
 * decisions are the labelled pairs the detector is measured and retrained on.
 */

export const FIELD_LABELS: Record<string, string> = {
  phone: "Phone number", price: "Price", size: "Size", geo: "Map pin", beds: "Bedrooms", baths: "Bathrooms",
  locality: "Area", ident: "Sector, block or plot no.", text: "Ad wording",
};
const PORTAL: Record<string, string> = { zameen: "Zameen", olx: "OLX", graana: "Graana", ilaan: "iLaan" };

const SIDE = { id: true, platform: true, url: true, title: true, category: true, purpose: true, pricePkr: true, sizeSqft: true, bedrooms: true, bathrooms: true, city: true, locality: true, imageUrls: true, description: true, firstSeenAt: true } as const;

type Raw = { id: string; platform: string; url: string; title: string; category: string; purpose: string; pricePkr: bigint; sizeSqft: { toString(): string }; bedrooms: number | null; bathrooms: number | null; city: string; locality: string; imageUrls: string[]; description: string | null; firstSeenAt: Date };

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

function side(l: Raw) {
  return {
    id: l.id, portal: PORTAL[l.platform] ?? l.platform, platform: l.platform, url: l.url, title: l.title, category: l.category.replace(/_/g, " "), purpose: l.purpose,
    price: Number(l.pricePkr), sqft: Number(l.sizeSqft.toString()), beds: l.bedrooms, baths: l.bathrooms, place: [l.locality, l.city].filter(Boolean).join(", "),
    photos: l.imageUrls, description: l.description?.trim() ?? "", host: hostOf(l.url), seen: l.firstSeenAt.toISOString(),
  };
}
export type Side = ReturnType<typeof side>;

const pending = { status: "PENDING" } as const;
/** Pairs a person can judge by eye: both ads have photos. */
const withPhotos = { ...pending, listingA: { imageUrls: { isEmpty: false } }, listingB: { imageUrls: { isEmpty: false } } } as const;
/** How many pairs the screen offers at once. */
export const QUEUE_SIZE = 6;

const chanceOf = (bits: number) => Math.round((1 / (1 + 2 ** -bits)) * 100);

export async function duplicateQueue() {
  const rows = await prisma.duplicatePair.findMany({
    where: withPhotos,
    orderBy: { score: "desc" },
    take: 200,
    select: {
      id: true, score: true,
      listingA: { select: { title: true, platform: true, imageUrls: true } },
      listingB: { select: { platform: true, imageUrls: true } },
    },
  });
  return rows
    .map((r) => {
      const score = Number(r.score);
      return {
        id: r.id, score, chance: chanceOf(score), title: r.listingA.title,
        photo: r.listingA.imageUrls[0] ?? r.listingB.imageUrls[0] ?? null,
        cross: r.listingA.platform !== r.listingB.platform,
        portals: [PORTAL[r.listingA.platform] ?? r.listingA.platform, PORTAL[r.listingB.platform] ?? r.listingB.platform] as [string, string],
      };
    })
    .sort((x, y) => Number(y.cross) - Number(x.cross) || y.score - x.score)
    .slice(0, QUEUE_SIZE);
}
export type QueueItem = Awaited<ReturnType<typeof duplicateQueue>>[number];

export async function duplicateStats() {
  const [open, same, different] = await Promise.all([
    prisma.duplicatePair.count({ where: withPhotos }),
    prisma.duplicatePair.count({ where: { status: "SAME" } }),
    prisma.duplicatePair.count({ where: { status: "DIFFERENT" } }),
  ]);
  const clusters = await prisma.listingCluster.count();
  return { open, same, different, clusters };
}

export async function duplicateDetail(id: string) {
  const p = await prisma.duplicatePair.findFirst({ where: { id, ...withPhotos }, select: { id: true, score: true, evidence: true, listingA: { select: SIDE }, listingB: { select: SIDE } } });
  if (!p) return null;
  const ev = (p.evidence ?? {}) as Record<string, number>;
  // fields worth under half a bit either way say nothing a person needs to read
  const signals = Object.entries(ev)
    .map(([k, bits]) => ({ key: k, label: FIELD_LABELS[k] ?? k, bits: Number(bits) }))
    .filter((e) => Math.abs(e.bits) >= 0.5)
    .sort((a, b) => Math.abs(b.bits) - Math.abs(a.bits));
  const score = Number(p.score);
  return {
    id: p.id, score, chance: chanceOf(score),
    same: signals.filter((e) => e.bits > 0).map((e) => e.label),
    differ: signals.filter((e) => e.bits < 0).map((e) => e.label),
    a: side(p.listingA), b: side(p.listingB),
  };
}

export type Verdict = "SAME" | "DIFFERENT";

export async function decideDuplicate(actor: AdminActor, id: string, verdict: Verdict): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const p = await tx.duplicatePair.findUnique({ where: { id }, select: { id: true, status: true, score: true } });
    if (!p) throw notFound("That pair is gone.");
    if (p.status !== "PENDING") throw conflict("Someone already decided this pair.");
    await tx.duplicatePair.update({ where: { id }, data: { status: verdict, decidedById: actor.id, decidedAt: new Date() } });
    await audit(tx, { actorId: actor.id, action: "duplicate.decided", entity: "duplicate_pair", entityId: id, before: { status: "PENDING" }, after: { status: verdict }, summary: verdict === "SAME" ? "Marked two ads as the same property" : "Marked two ads as different properties", ip: actor.ip });
  });
}

export async function undoDuplicate(actor: AdminActor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const p = await tx.duplicatePair.findUnique({ where: { id }, select: { status: true } });
    if (!p || p.status === "PENDING") throw notFound("There is nothing to undo.");
    await tx.duplicatePair.update({ where: { id }, data: { status: "PENDING", decidedById: null, decidedAt: null } });
    await audit(tx, { actorId: actor.id, action: "duplicate.undone", entity: "duplicate_pair", entityId: id, before: { status: p.status }, after: { status: "PENDING" }, summary: "Reopened a duplicate pair", ip: actor.ip });
  });
}
