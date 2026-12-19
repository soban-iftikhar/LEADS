"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { ApiError, buyerNearby } from "@/lib/api";
import type { CardListing, NearbyCategory, NearbyPlace } from "../types";
import type { PlaceLayer } from "./LocationMap";
import type { Located } from "./mapkit";

const LocationMap = dynamic(() => import("./LocationMap").then((m) => m.LocationMap), { ssr: false, loading: () => <div className="b-lmap" aria-busy="true" /> });

// each group has its own colour, so several groups on the map stay easy to tell apart
const KINDS: { key: NearbyCategory; label: string; icon: IconName; color: string }[] = [
  { key: "banks", label: "Banks", icon: "bank", color: "#5b5bd6" },
  { key: "bus-stops", label: "Bus stops", icon: "bus", color: "#c27c00" },
  { key: "hospitals", label: "Hospitals", icon: "hospital", color: "#0e8f9a" },
  { key: "markets", label: "Markets", icon: "cart", color: "#d9620a" },
  { key: "masjids", label: "Masjids", icon: "masjid", color: "#1f8a5b" },
  { key: "parks", label: "Parks", icon: "tree", color: "#5f9a1c" },
  { key: "pharmacies", label: "Pharmacies", icon: "pill", color: "#9b51e0" },
  { key: "schools", label: "Schools", icon: "school", color: "#2f6fd6" },
];
const ERROR = "Nearby places are not available right now.";

type Places = Partial<Record<NearbyCategory, NearbyPlace[]>>;
type Search = { label: string; places: NearbyPlace[] };
// answers kept while the page is open, so coming back to the tab shows them at once
const seen = new Map<string, Places>();
// one request per group and listing, shared by the background load and a click
const asking = new Map<string, Promise<NearbyPlace[]>>();

function fetchGroup(listingId: string, key: NearbyCategory): Promise<NearbyPlace[]> {
  const have = seen.get(listingId)?.[key];
  if (have) return Promise.resolve(have);
  const id = `${listingId}:${key}`;
  let p = asking.get(id);
  if (!p) {
    p = buyerNearby(listingId, { cat: key })
      .then((r) => {
        seen.set(listingId, { ...seen.get(listingId), [key]: r.places });
        return r.places;
      })
      .finally(() => asking.delete(id));
    asking.set(id, p);
  }
  return p;
}

/** Fetches the map's code while the page is idle, so the Location tab opens without waiting for it. */
export function PreloadMap() {
  useEffect(() => {
    const go = () => void import("./LocationMap");
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(go, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(go, 2000);
    return () => clearTimeout(t);
  }, []);
  return null;
}

/** Location tab: the property on the map. Homes for sale and places nearby are added one group at a time, by choice. */
export function LocationTab({ listingId, address, lat, lng, exact, near }: { listingId: string; address: string; lat: number; lng: number; exact: boolean; near: CardListing[] }) {
  const [places, setPlaces] = useState<Places>(() => seen.get(listingId) ?? {});
  const [on, setOn] = useState<ReadonlySet<NearbyCategory>>(new Set());
  const [homesOn, setHomesOn] = useState(false);
  const [failed, setFailed] = useState<ReadonlySet<NearbyCategory>>(new Set());
  const [focus, setFocus] = useState<NearbyPlace[] | null>(null);
  const [text, setText] = useState("");
  const [search, setSearch] = useState<Search | null>(null);
  const [note, setNote] = useState("");

  const homes = useMemo(() => near.filter((c): c is Located => c.lat !== null && c.lng !== null), [near]);
  const layers = useMemo<PlaceLayer[]>(
    () => [
      ...KINDS.filter((k) => on.has(k.key)).map((k) => ({ ...k, places: places[k.key] ?? [] })),
      ...(search ? [{ key: "search", label: search.label, icon: "star" as const, color: "var(--b-mark)", places: search.places }] : []),
    ],
    [on, places, search],
  );

  // Every group is fetched in the background as soon as the tab opens, one after another (the
  // place service takes one question a second), so a click usually finds its places ready.
  useEffect(() => {
    let stop = false;
    const start = setTimeout(async () => {
      for (const k of KINDS) {
        if (stop) return;
        try {
          const found = await fetchGroup(listingId, k.key);
          if (!stop) setPlaces((cur) => (cur[k.key] ? cur : { ...cur, [k.key]: found }));
        } catch {
          return; // busy or down: a click asks again and says so
        }
      }
    }, 400);
    return () => {
      stop = true;
      clearTimeout(start);
    };
  }, [listingId]);

  async function load(key: NearbyCategory): Promise<NearbyPlace[] | null> {
    try {
      const found = await fetchGroup(listingId, key);
      setPlaces((cur) => ({ ...cur, [key]: found }));
      return found;
    } catch (e) {
      setFailed((cur) => new Set(cur).add(key));
      setNote(e instanceof ApiError ? e.message : ERROR);
      return null;
    }
  }

  async function toggle(key: NearbyCategory) {
    setNote("");
    const next = new Set(on);
    if (on.has(key) && !failed.has(key)) {
      next.delete(key);
      setOn(next);
      return;
    }
    setOn(next.add(key));
    setFailed((cur) => new Set([...cur].filter((k) => k !== key)));
    const found = await load(key);
    if (found) {
      setFocus(found);
      if (!found.length) setNote(`No ${KINDS.find((k) => k.key === key)!.label.toLowerCase()} found close by.`);
    }
  }

  async function find(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (q.length < 2) return;
    setNote("Searching…");
    try {
      const r = await buyerNearby(listingId, { q });
      setSearch({ label: q, places: r.places });
      setFocus(r.places);
      setNote(r.places.length ? `${r.places.length} found for “${q}”.` : `Nothing found near this property for “${q}”.`);
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : ERROR);
    }
  }

  const at = `${lat},${lng}`;
  return (
    <section aria-label="Location">
      <div className="b-loctools">
        <form className="b-nsearch" role="search" onSubmit={find}>
          <Icon name="search" size={17} strokeWidth={2.2} />
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} enterKeyHint="search" placeholder="Search nearby, e.g. gym or petrol" aria-label="Search near this property" />
          {search && (
            <button
              type="button"
              className="clear"
              aria-label="Clear search"
              onClick={() => {
                setSearch(null);
                setText("");
                setNote("");
              }}
            >
              <Icon name="x" size={15} strokeWidth={2.4} />
            </button>
          )}
          <button type="submit" className="b-btn k sm">
            Find
          </button>
        </form>
        <div className="b-mkeys" role="group" aria-label="Show on the map">
          {homes.length > 0 && (
            <button type="button" className="b-mkey" aria-pressed={homesOn} onClick={() => setHomesOn(!homesOn)}>
              <Icon name="home" size={16} strokeWidth={2} />
              For sale nearby <small>{homes.length}</small>
            </button>
          )}
          {KINDS.map((k) => {
            const active = on.has(k.key);
            const found = places[k.key];
            return (
              <button key={k.key} type="button" className="b-mkey" style={{ "--c": k.color } as CSSProperties} aria-pressed={active} aria-busy={active && !found && !failed.has(k.key)} onClick={() => void toggle(k.key)}>
                <Icon name={k.icon} size={16} strokeWidth={2} />
                {k.label} {active && found && <small>{found.length}</small>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="b-muted" role="status">
        {note}
      </p>
      <LocationMap lat={lat} lng={lng} exact={exact} layers={layers} homes={homesOn ? homes : []} focus={focus} />
      <div className="b-locfoot">
        <p>
          <Icon name="pin" size={17} strokeWidth={2.2} />
          <span>
            {address}
            {!exact && <small>The pin shows the area, not the exact spot.</small>}
          </span>
        </p>
        <div className="b-row">
          <a className="b-btn sm o2" href={`https://www.google.com/maps/search/?api=1&query=${at}`} target="_blank" rel="noopener noreferrer">
            <Icon name="map" size={15} />
            Google Maps
          </a>
          <a className="b-btn sm o2" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at}`} target="_blank" rel="noopener noreferrer">
            <Icon name="street" size={15} />
            Street View
          </a>
        </div>
      </div>
    </section>
  );
}
