import "server-only";
import crypto from "node:crypto";
import { Redis } from "ioredis";
import { z } from "zod";
import { prisma } from "@/server/db";
import { ON_SITE } from "@/server/db/soft-delete";
import { env } from "@/server/env";
import { AppError, notFound } from "@/server/http/errors";
import { nearestPlaces } from "@/features/buyer/nearest";
import { distanceMetres } from "@/features/buyer/query";
import type { FoundPlace, NearbyCategory, NearbyPlace } from "@/features/buyer/types";

/**
 * Places from OpenStreetMap's Nominatim, for the property map ("What is nearby") and the map
 * search. Asked from the server only. The free service allows one request a second for the whole
 * site, so every request waits for its turn in Redis, and answers are kept for 30 days. Nearby
 * answers are stored per ~500 m square, so listings in one street share them.
 */

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const PAGE_FULL = 40;
const LIMIT = 20;
const TTL_SEC = 30 * 86_400;
const TURN_MS = 1100;
const TURN_TRIES = 50;
const KM_PER_DEGREE = 111.32;
const CELL = 0.005;

const TAGS: Record<NearbyCategory, { q: string; label: string }> = {
  banks: { q: "[amenity=bank]", label: "Bank" },
  "bus-stops": { q: "[highway=bus_stop]", label: "Bus stop" },
  hospitals: { q: "[amenity=hospital]", label: "Hospital" },
  markets: { q: "[shop=supermarket]", label: "Market" },
  masjids: { q: "[amenity=place_of_worship]", label: "Masjid" },
  parks: { q: "[leisure=park]", label: "Park" },
  pharmacies: { q: "[amenity=pharmacy]", label: "Pharmacy" },
  schools: { q: "[amenity=school]", label: "School" },
};

const answerSchema = z.array(
  z.object({
    osm_type: z.string().optional(),
    osm_id: z.number().optional(),
    name: z.string().nullish(),
    display_name: z.string(),
    lat: z.coerce.number(),
    lon: z.coerce.number(),
    extratags: z.record(z.string(), z.string()).nullish(),
  }),
);
const storedSchema = z.array(z.object({ id: z.string(), name: z.string(), sub: z.string(), lat: z.number(), lng: z.number() }));

type Point = { lat: number; lng: number };
type Box = { west: number; north: number; east: number; south: number };

let client: Redis | undefined;
const redis = () => (client ??= new Redis(env().REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false }));
const unavailable = () => new AppError(503, "Nearby places are not available right now. Try again in a minute.");

/** Waits until this request may go out: one a second across every server process. */
async function turn(): Promise<void> {
  for (let i = 0; i < TURN_TRIES; i++) {
    if (await redis().set("nominatim:turn", "1", "PX", TURN_MS, "NX")) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw unavailable();
}

async function ask(q: string, box: Box, limit: number, keep: (tags: Record<string, string>) => boolean = () => true): Promise<{ places: FoundPlace[]; full: boolean }> {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    q,
    format: "jsonv2",
    limit: String(limit),
    bounded: "1",
    extratags: "1",
    viewbox: [box.west, box.north, box.east, box.south].map((n) => n.toFixed(5)).join(","),
    "accept-language": "en",
  }).toString();
  try {
    await turn();
    const res = await fetch(url, { headers: { "User-Agent": "property-site/1.0" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) throw new Error(`nominatim answered ${res.status}`);
    const found = answerSchema.parse(await res.json());
    const places = found
      .filter((x) => keep(x.extratags ?? {}))
      .map((x) => {
        const [first = "", ...rest] = x.display_name.split(", ");
        return { id: `${x.osm_type ?? ""}${x.osm_id ?? x.display_name}`, name: x.name ?? "", sub: (x.name ? rest : [first, ...rest]).slice(0, 2).join(", "), lat: x.lat, lng: x.lon };
      });
    return { places, full: found.length >= limit };
  } catch (e) {
    if (e instanceof AppError) throw e;
    console.warn("[nearby]", e instanceof Error ? e.message : e);
    throw unavailable();
  }
}

async function cached(key: string, load: () => Promise<FoundPlace[]>): Promise<FoundPlace[]> {
  try {
    const hit = await redis().get(key);
    const parsed = hit ? storedSchema.safeParse(JSON.parse(hit)) : null;
    if (parsed?.success) return parsed.data;
  } catch {
    // Redis down or an unreadable value: ask again
  }
  const places = await load();
  redis()
    .set(key, JSON.stringify(places), "EX", TTL_SEC)
    .catch(() => {});
  return places;
}

const hash = (text: string) => crypto.createHash("sha1").update(text.toLowerCase()).digest("hex").slice(0, 16);
const boxAround = (at: Point, km: number): Box => {
  const dLat = km / KM_PER_DEGREE;
  const dLng = km / (KM_PER_DEGREE * Math.cos((at.lat * Math.PI) / 180));
  return { west: at.lng - dLng, north: at.lat + dLat, east: at.lng + dLng, south: at.lat - dLat };
};

export async function nearbyPlaces(listingId: string, input: { cat?: NearbyCategory; q?: string }): Promise<{ label: string; places: NearbyPlace[] }> {
  const l = await prisma.listing.findFirst({
    where: { id: listingId, ...ON_SITE, status: { in: ["APPROVED", "SOLD", "PAUSED"] } },
    select: { lat: true, lng: true, locality: { select: { lat: true, lng: true, parent: { select: { lat: true, lng: true } } } } },
  });
  if (!l) throw notFound();
  const src = [l, l.locality, l.locality?.parent].find((o) => o && o.lat !== null && o.lng !== null);
  if (!src) throw new AppError(404, "This property has no map location yet.");
  const at = { lat: Number(String(src.lat)), lng: Number(String(src.lng)) };
  const cell = { lat: Math.round(at.lat / CELL) * CELL, lng: Math.round(at.lng / CELL) * CELL };

  const text = (input.q ?? "").trim();
  const tag = input.cat ? TAGS[input.cat] : null;
  // square brackets are the service's tag syntax, not something to search for
  const q = tag?.q ?? text.replace(/[[\]]/g, " ").trim();
  const label = tag?.label ?? text;
  if (!q) return { label, places: [] };
  // places of worship include other faiths; untagged ones are kept, as most masjids here are untagged
  const keep = input.cat === "masjids" ? (t: Record<string, string>) => !t.religion || t.religion === "muslim" : undefined;

  const places = await cached(`nearby:v2:${cell.lat.toFixed(3)},${cell.lng.toFixed(3)}:${input.cat ?? `q:${hash(q)}`}`, () => nearestPlaces((km) => ask(q, boxAround(cell, km), PAGE_FULL, keep)));
  return {
    label,
    places: places
      .map((p) => ({ ...p, name: p.name || label, metres: distanceMetres(at, p) }))
      .sort((a, b) => a.metres - b.metres)
      .slice(0, LIMIT),
  };
}

const CITY_MARGIN = 0.05; // degrees, about 5 km around the known areas

/** Places in a city by name ("Centaurus", "Street 41"), for the map search box. */
export async function findPlaces(citySlug: string, q: string): Promise<FoundPlace[]> {
  const city = await prisma.region.findFirst({ where: { slug: citySlug, active: true }, select: { id: true } });
  if (!city) throw notFound();
  const { _min: min, _max: max } = await prisma.locality.aggregate({ where: { regionId: city.id, lat: { not: null }, lng: { not: null } }, _min: { lat: true, lng: true }, _max: { lat: true, lng: true } });
  if (min.lat === null || min.lng === null || max.lat === null || max.lng === null) return [];
  const box = { west: Number(min.lng) - CITY_MARGIN, north: Number(max.lat) + CITY_MARGIN, east: Number(max.lng) + CITY_MARGIN, south: Number(min.lat) - CITY_MARGIN };
  const text = q.replace(/[[\]]/g, " ").trim();
  if (text.length < 2) return [];
  const places = await cached(`places:v1:${city.id}:${hash(text)}`, async () => (await ask(text, box, 6)).places);
  return places.map((p) => ({ ...p, name: p.name || p.sub.split(", ")[0] || text }));
}
