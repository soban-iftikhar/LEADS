import "server-only";
import crypto from "node:crypto";
import { Redis } from "ioredis";
import { z } from "zod";
import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { AppError, notFound } from "@/server/http/errors";
import { distanceMetres } from "@/features/buyer/query";
import type { NearbyCategory, NearbyPlace } from "@/features/buyer/types";

/**
 * "What is nearby" on the Location tab (DESIGN_GUIDE 7.3). OpenStreetMap Overpass is asked from the
 * server only, within 3 km of the listing, and the answer is kept in Redis for 7 days per listing
 * and category, so the free service sees each question about once a week.
 */

const ENDPOINT = "https://overpass-api.de/api/interpreter";
const RADIUS_M = 3000;
const LIMIT = 12;
const TTL_SEC = 7 * 86_400;

/** OSM tag filters per category; several filters are OR-ed. */
const TAGS: Record<NearbyCategory, { filters: string[]; label: string }> = {
  banks: { filters: ['["amenity"="bank"]', '["amenity"="atm"]'], label: "Bank" },
  "bus-stops": { filters: ['["highway"="bus_stop"]', '["public_transport"="station"]'], label: "Bus stop" },
  hospitals: { filters: ['["amenity"="hospital"]', '["amenity"="clinic"]'], label: "Hospital" },
  markets: { filters: ['["shop"="supermarket"]', '["shop"="mall"]', '["amenity"="marketplace"]'], label: "Market" },
  masjids: { filters: ['["amenity"="place_of_worship"]["religion"="muslim"]'], label: "Masjid" },
  parks: { filters: ['["leisure"="park"]'], label: "Park" },
  pharmacies: { filters: ['["amenity"="pharmacy"]', '["shop"="chemist"]'], label: "Pharmacy" },
  schools: { filters: ['["amenity"="school"]', '["amenity"="college"]'], label: "School" },
};

/** Free text maps to a category when it names one ("masjid", "school", "atm"…). */
const WORDS: [RegExp, NearbyCategory][] = [
  [/^(masjid|masjids|mosque|mosques)$/i, "masjids"],
  [/^(school|schools|college|colleges)$/i, "schools"],
  [/^(hospital|hospitals|clinic|clinics)$/i, "hospitals"],
  [/^(market|markets|supermarket|mall|bazaar|store)$/i, "markets"],
  [/^(pharmacy|pharmacies|chemist|medical store)$/i, "pharmacies"],
  [/^(park|parks|green belt)$/i, "parks"],
  [/^(bank|banks|atm|atms)$/i, "banks"],
  [/^(bus|bus stop|bus stops|metro|wagon)$/i, "bus-stops"],
];

const answerSchema = z.object({
  elements: z.array(
    z.object({
      type: z.string(),
      id: z.number(),
      lat: z.number().optional(),
      lon: z.number().optional(),
      center: z.object({ lat: z.number(), lon: z.number() }).optional(),
      tags: z.record(z.string(), z.string()).optional(),
    }),
  ),
});

let client: Redis | undefined;
const redis = () => (client ??= new Redis(env().REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false }));

const escape = (s: string) => s.replace(/[\\"]/g, "").replace(/[.*+?^${}()|[\]]/g, "\\$&");

function query(at: { lat: number; lng: number }, filters: string[]): string {
  const around = `(around:${RADIUS_M},${at.lat.toFixed(5)},${at.lng.toFixed(5)})`;
  return `[out:json][timeout:20];(${filters.map((f) => `nwr${f}${around};`).join("")});out center 80;`;
}

async function ask(at: { lat: number; lng: number }, filters: string[], fallbackName: string): Promise<NearbyPlace[]> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "property-site/1.0" },
    body: new URLSearchParams({ data: query(at, filters) }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new AppError(503, "Nearby places are not available right now. Try again in a minute.");
  const { elements } = answerSchema.parse(await res.json());
  const places = new Map<string, NearbyPlace>();
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (lat === undefined || lng === undefined) continue;
    const t = e.tags ?? {};
    const name = t["name:en"] || t.name || fallbackName;
    const sub = [t["addr:street"], t["addr:suburb"] || t["addr:city"]].filter(Boolean).join(", ") || t.operator || "";
    const metres = distanceMetres(at, { lat, lng });
    // the same place mapped as a point and a building: keep one
    const key = `${name.toLowerCase()}|${Math.round(lat * 2000)}|${Math.round(lng * 2000)}`;
    if (!places.has(key)) places.set(key, { id: `${e.type[0]}${e.id}`, name, sub, lat, lng, metres });
  }
  return [...places.values()].sort((a, b) => a.metres - b.metres).slice(0, LIMIT);
}

export async function nearbyPlaces(listingId: string, input: { cat?: NearbyCategory; q?: string }): Promise<{ label: string; places: NearbyPlace[] }> {
  const l = await prisma.listing.findFirst({
    where: { id: listingId, archivedAt: null, status: { in: ["APPROVED", "SOLD", "PAUSED"] } },
    select: { lat: true, lng: true, locality: { select: { lat: true, lng: true, parent: { select: { lat: true, lng: true } } } } },
  });
  if (!l) throw notFound();
  const src = [l, l.locality, l.locality?.parent].find((o) => o && o.lat !== null && o.lng !== null);
  if (!src) throw new AppError(404, "This property has no map location yet.");
  const at = { lat: Number(String(src.lat)), lng: Number(String(src.lng)) };

  const text = input.q?.trim();
  const cat = input.cat ?? (text ? WORDS.find(([re]) => re.test(text))?.[1] : undefined);
  const filters = cat ? TAGS[cat].filters : [`["name"~"${escape(text ?? "")}",i]`];
  const label = cat ? TAGS[cat].label : (text ?? "");
  const key = `nearby:v1:${listingId}:${cat ?? `q:${crypto.createHash("sha1").update((text ?? "").toLowerCase()).digest("hex").slice(0, 16)}`}`;

  try {
    const hit = await redis().get(key);
    if (hit) return { label, places: JSON.parse(hit) as NearbyPlace[] };
  } catch {
    // Redis down: ask Overpass directly
  }
  const places = await ask(at, filters, label);
  redis()
    .set(key, JSON.stringify(places), "EX", TTL_SEC)
    .catch(() => {});
  return { label, places };
}
