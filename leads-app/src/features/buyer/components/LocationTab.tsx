"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerNearby } from "@/lib/api";
import { distanceText } from "../query";
import type { NearbyCategory, NearbyPlace } from "../types";

const PropertyMap = dynamic(() => import("./PropertyMap").then((m) => m.PropertyMap), { ssr: false, loading: () => <div className="b-lmap" aria-busy="true" /> });

const CHIPS: { key: NearbyCategory; label: string }[] = [
  { key: "banks", label: "Banks" },
  { key: "bus-stops", label: "Bus stops" },
  { key: "hospitals", label: "Hospitals" },
  { key: "markets", label: "Markets" },
  { key: "masjids", label: "Masjids" },
  { key: "parks", label: "Parks" },
  { key: "pharmacies", label: "Pharmacies" },
  { key: "schools", label: "Schools" },
];

type Result = { label: string; places: NearbyPlace[] };

/** Location tab (DESIGN_GUIDE 7.3): the property on a map and what is near it, nearest first. */
export function LocationTab({ listingId, address, lat, lng, exact }: { listingId: string; address: string; lat: number; lng: number; exact: boolean }) {
  const [cat, setCat] = useState<NearbyCategory | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const call = useRef(0);

  async function find(q: { cat?: NearbyCategory; q?: string }, label: string) {
    const id = ++call.current; // a slower earlier answer must not replace a newer one
    setBusy(true);
    setError("");
    setPicked(null);
    try {
      const r = await buyerNearby(listingId, q);
      if (id === call.current) setResult({ label, places: r.places });
    } catch (e) {
      if (id !== call.current) return;
      setResult(null);
      setError(e instanceof ApiError ? e.message : "Nearby places are not available right now.");
    } finally {
      if (id === call.current) setBusy(false);
    }
  }

  const clear = () => {
    call.current++;
    setCat(null);
    setText("");
    setResult(null);
    setPicked(null);
    setError("");
    setBusy(false);
  };
  const at = `${lat},${lng}`;

  return (
    <>
      <p className="b-addr" style={{ marginBottom: 16 }}>
        <Icon name="pin" size={17} strokeWidth={2.2} />
        {address}
      </p>
      <div className="b-loc">
        <PropertyMap lat={lat} lng={lng} exact={exact} places={result?.places ?? []} picked={picked} onPick={setPicked} />
        <section className="b-near" aria-labelledby="near-title">
          <h3 id="near-title">What is nearby</h3>
          <form
            className="b-nsearch"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = text.trim();
              if (q.length < 2) return;
              setCat(null);
              void find({ q }, q);
            }}
          >
            <Icon name="search" size={17} strokeWidth={2.2} />
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder="Search nearby: masjid, school, market…" aria-label="Search nearby" />
          </form>
          <div className="b-chips">
            {CHIPS.map((c) => (
              <button
                key={c.key}
                type="button"
                className="b-nchip"
                aria-pressed={cat === c.key}
                onClick={() => {
                  setCat(c.key);
                  setText("");
                  void find({ cat: c.key }, c.label);
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
          {error && (
            <span className="b-err" role="alert">
              {error}
            </span>
          )}
          {(busy || result) && (
            <div className="b-nnote">
              <span role="status">{busy ? "Looking around the property…" : `${result!.places.length} ${result!.places.length === 1 ? "result" : "results"} for “${result!.label}”, nearest first (straight-line distance)`}</span>
              <button type="button" onClick={clear}>
                × Show the property
              </button>
            </div>
          )}
          <ol className="b-nlist">
            {!busy &&
              result?.places.map((p, i) => (
                <li key={p.id}>
                  <button type="button" className="b-nrow" aria-pressed={picked === p.id} onClick={() => setPicked(p.id)}>
                    <span className="num">{i + 1}</span>
                    <span className="nm">
                      <b>{p.name}</b>
                      {p.sub && <span>{p.sub}</span>}
                    </span>
                    <span className="d">{distanceText(p.metres)}</span>
                  </button>
                </li>
              ))}
          </ol>
          {!exact && <span className="b-muted">The pin shows the area, not the exact spot.</span>}
          <div className="b-two">
            <a className="b-btn sm o2" href={`https://www.google.com/maps/search/?api=1&query=${at}`} target="_blank" rel="noopener noreferrer">
              <Icon name="map" size={15} />
              Google Maps
            </a>
            <a className="b-btn sm o2" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at}`} target="_blank" rel="noopener noreferrer">
              <Icon name="street" size={15} />
              Street View
            </a>
          </div>
        </section>
      </div>
    </>
  );
}
