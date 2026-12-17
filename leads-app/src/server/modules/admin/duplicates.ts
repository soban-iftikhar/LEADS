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
  phone: "Same phone number", price: "Asking price", size: "Size", geo: "Map position", beds: "Bedrooms", baths: "Bathrooms",
  locality: "Area name", ident: "Plot, street or floor", text: "Wording of the ad",
};
const PORTAL: Record<string, string> = { zameen: "Zameen", olx: "OLX", graana: "Graana", ilaan: "iLaan" };

const SIDE = { id: true, platform: true, url: true, title: true, category: true, purpose: true, pricePkr: true, sizeSqft: true, bedrooms: true, bathrooms: true, city: true, locality: true, imageUrls: true, firstSeenAt: true } as const;

type Raw = { id: string; platform: string; url: string; title: string; category: string; purpose: string; pricePkr: bigint; sizeSqft: { toString(): string }; bedrooms: number | null; bathrooms: number | null; city: string; locality: string; imageUrls: string[]; firstSeenAt: Date };

function side(l: Raw) {
  return {
    id: l.id, portal: PORTAL[l.platform] ?? l.platform, platform: l.platform, url: l.url, title: l.title, category: l.category.replace(/_/g, " "), purpose: l.purpose,
    price: Number(l.pricePkr), sqft: Number(l.sizeSqft.toString()), beds: l.bedrooms, baths: l.bathrooms, place: [l.locality, l.city].filter(Boolean).join(", "),
    photo: l.imageUrls[0] ?? null, seen: l.firstSeenAt.toISOString(),
  };
}
export type Side = ReturnType<typeof side>;

const pending = { status: "PENDING" } as const;

export async function duplicateQueue() {
  const rows = await prisma.duplicatePair.findMany({
    where: pending,
    orderBy: { score: "desc" },
    take: 200,
    select: { id: true, score: true, listingA: { select: { title: true, platform: true } }, listingB: { select: { title: true, platform: true } } },
  });
  return rows
    .map((r) => ({ id: r.id, score: Number(r.score), a: r.listingA.title, b: r.listingB.title, cross: r.listingA.platform !== r.listingB.platform, portals: `${PORTAL[r.listingA.platform] ?? r.listingA.platform} · ${PORTAL[r.listingB.platform] ?? r.listingB.platform}` }))
    .sort((x, y) => Number(y.cross) - Number(x.cross) || y.score - x.score);
}

export async function duplicateStats() {
  const [open, same, different] = await Promise.all([
    prisma.duplicatePair.count({ where: pending }),
    prisma.duplicatePair.count({ where: { status: "SAME" } }),
    prisma.duplicatePair.count({ where: { status: "DIFFERENT" } }),
  ]);
  const clusters = await prisma.listingCluster.count();
  return { open, same, different, clusters };
}

export async function duplicateDetail(id: string) {
  const p = await prisma.duplicatePair.findFirst({ where: { id, ...pending }, select: { id: true, score: true, evidence: true, listingA: { select: SIDE }, listingB: { select: SIDE } } });
  if (!p) return null;
  const ev = (p.evidence ?? {}) as Record<string, number>;
  const evidence = Object.entries(ev)
    .map(([k, bits]) => ({ key: k, label: FIELD_LABELS[k] ?? k, bits: Number(bits) }))
    .sort((a, b) => Math.abs(b.bits) - Math.abs(a.bits));
  const score = Number(p.score);
  // 2^bits is the odds; bits above zero favour "same"
  const chance = Math.round((1 / (1 + 2 ** -score)) * 100);
  return { id: p.id, score, chance, evidence, a: side(p.listingA), b: side(p.listingB) };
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
