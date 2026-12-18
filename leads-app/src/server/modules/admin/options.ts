import "server-only";
import { byLabel, type Option } from "@/lib/options";
import { prisma } from "@/server/db";
import { notArchived, ON_SITE } from "@/server/db/soft-delete";
import { isPlaceholderEmail } from "@/server/modules/prospects/account";
import { CUSTOMER, customerName } from "./lists";

/** Filter and form choices that live in the config tables (cities, areas, plans, portals). */

export async function cityFilter(): Promise<Option[]> {
  const rows = await prisma.region.findMany({ where: { active: true }, select: { slug: true, name: true } });
  return byLabel(rows.map((r) => ({ value: r.slug, label: r.name })));
}

/** Active areas in active cities. An area name two cities share is listed once and finds both. */
export async function areaFilter(): Promise<Option[]> {
  const rows = await prisma.locality.findMany({ where: { ...notArchived(), active: true, region: { active: true } }, distinct: ["slug"], select: { slug: true, name: true } });
  return byLabel(rows.map((r) => ({ value: r.slug, label: r.name })));
}

export async function planFilter(): Promise<Option[]> {
  const rows = await prisma.packagePlan.findMany({ select: { id: true, name: true } });
  return byLabel(rows.map((r) => ({ value: r.id, label: r.name })));
}

export async function portalFilter(): Promise<Option[]> {
  const rows = await prisma.portal.findMany({ where: notArchived(), select: { slug: true, name: true } });
  return byLabel(rows.map((r) => ({ value: r.slug, label: r.name })));
}

/** Who a listing can be added for. */
export async function customerOptions(): Promise<Option[]> {
  const rows = await prisma.user.findMany({ where: { kind: { in: ["OWNER", "AGENT", "AGENCY"] }, status: { in: ["ACTIVE", "PENDING_APPROVAL"] } }, select: { id: true, ...CUSTOMER.select } });
  // an account we made from a seller's ad has a made-up email until they sign up (DR-59)
  return byLabel(rows.map((u) => ({ value: u.id, label: `${customerName(u)} (${isPlaceholderEmail(u.email) ? "hasn't signed up yet" : u.email})` })));
}

/** One area by id, with its city: names repeat between cities. */
export async function areaOptions(): Promise<Option[]> {
  const rows = await prisma.locality.findMany({ where: { ...notArchived(), active: true, region: { active: true } }, select: { id: true, name: true, region: { select: { name: true } } } });
  return byLabel(rows.map((r) => ({ value: r.id, label: `${r.name}, ${r.region.name}` })));
}

/** Live listings a package can be bought for. */
export async function liveListingOptions(): Promise<Option[]> {
  const rows = await prisma.listing.findMany({ where: { ...ON_SITE, status: "APPROVED" }, select: { id: true, title: true, locality: { select: { name: true } }, customer: CUSTOMER } });
  return byLabel(rows.map((l) => ({ value: l.id, label: `${l.title}${l.locality ? `, ${l.locality.name}` : ""} (${customerName(l.customer)})` })));
}

export async function planOnSaleOptions(): Promise<Option[]> {
  const rows = await prisma.packagePlan.findMany({ where: { ...notArchived(), active: true }, select: { id: true, name: true, leadCount: true } });
  return byLabel(rows.map((r) => ({ value: r.id, label: `${r.name} (${r.leadCount} leads)` })));
}
