"use client";

import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { DEFAULT_RADIUS, MAX_POINTS, RADII, areaText, distanceMetres, parseArea, radiusText, searchHref, type Filters, type LatLng, type MapArea } from "../query";
import type { CardListing } from "../types";
import { ListingCard } from "./ListingCard";

type Leaflet = typeof import("leaflet");
type Tool = "draw" | "circle" | null;

const shape = { color: "#141413", weight: 2, dashArray: "6 6", fillColor: "#F2C230", fillOpacity: 0.12, interactive: false } as const;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Map search (DESIGN_GUIDE 6.1): results on the left, price pins on the right. Hovering a card lights
 * its pin; clicking a pin lights the card and scrolls to it. Draw an area or a radius to search inside it.
 */
export function MapSplit({ city, filters, items, points }: { city: string; filters: Filters; items: CardListing[]; points: CardListing[] }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const L = useRef<Leaflet | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const pins = useRef(new Map<string, Marker>());
  const areaLayer = useRef<LayerGroup | null>(null);
  const draft = useRef<LatLng[]>([]);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [pending, start] = useTransition();
  const area = parseArea(filters.within);

  const apply = (next: MapArea | null) => {
    setTool(null);
    start(() => router.push(searchHref(city, { ...filters, view: "map", page: 1, within: next ? areaText(next) : undefined }), { scroll: false }));
  };

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then(({ default: lf }) => {
      if (cancelled || !box.current) return;
      const m = lf.map(box.current, { scrollWheelZoom: true, zoomControl: true }).setView([33.6, 73.05], 11);
      lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      areaLayer.current = lf.layerGroup().addTo(m);
      L.current = lf;
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      pins.current.clear();
    };
  }, []);

  // pins for every match; the map frames them (or the drawn area)
  useEffect(() => {
    const lf = L.current;
    const m = map.current;
    if (!ready || !lf || !m) return;
    pins.current.forEach((p) => p.remove());
    pins.current.clear();
    for (const p of points) {
      if (p.lat === null || p.lng === null) continue;
      const marker = lf
        .marker([p.lat, p.lng], { icon: lf.divIcon({ className: "b-lf-price", html: `<span>${esc(p.priceShort)}</span>`, iconSize: [0, 0] }), title: p.title, keyboard: true, riseOnHover: true })
        .bindPopup(
          `<a class="b-popcard" href="${esc(p.href)}"><div class="im">${p.image ? `<img src="${esc(p.image)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ""}</div><div class="tx"><b>PKR ${esc(p.priceShort)}</b><span>${esc(p.title)}</span></div></a>`,
          { closeButton: false, offset: [0, -34] },
        )
        .on("click", () => {
          setPicked(p.id);
          document.querySelector(`[data-listing="${p.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        })
        .addTo(m);
      pins.current.set(p.id, marker);
    }
    areaLayer.current?.clearLayers();
    if (area) {
      const layer = area.kind === "circle" ? lf.circle(area.center, { ...shape, radius: area.metres }) : lf.polygon(area.points, shape);
      layer.addTo(areaLayer.current!);
      m.fitBounds(layer.getBounds(), { padding: [32, 32] });
    } else {
      const ll = points.filter((p) => p.lat !== null).map((p) => [p.lat!, p.lng!] as LatLng);
      if (ll.length) m.fitBounds(lf.latLngBounds(ll), { padding: [48, 48], maxZoom: 14 });
    }
    // area is derived from filters.within
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, points, filters.within]);

  // light up the hovered or picked pin
  useEffect(() => {
    pins.current.forEach((marker, id) => {
      const el = marker.getElement();
      el?.classList.toggle("on", id === hover || id === picked);
      if (id === hover || id === picked) marker.setZIndexOffset(1000);
      else marker.setZIndexOffset(0);
    });
  }, [hover, picked, ready, points]);

  const at = (e: React.PointerEvent<HTMLDivElement>): LatLng => {
    const r = e.currentTarget.getBoundingClientRect();
    const { lat, lng } = map.current!.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]);
    return [lat, lng];
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!map.current || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draft.current = [at(e)];
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const lf = L.current;
    if (!lf || !areaLayer.current || !draft.current.length) return;
    const p = at(e);
    draft.current = tool === "circle" ? [draft.current[0]!, p] : [...draft.current, p];
    areaLayer.current.clearLayers();
    if (tool === "circle") {
      const [c, q] = draft.current;
      lf.circle(c!, { ...shape, radius: distanceMetres({ lat: c![0], lng: c![1] }, { lat: q![0], lng: q![1] }) }).addTo(areaLayer.current);
    } else lf.polyline(draft.current, { ...shape, fill: false, weight: 3 }).addTo(areaLayer.current);
  };
  const onUp = () => {
    const d = draft.current;
    draft.current = [];
    if (!d.length) return;
    if (tool === "circle") {
      const [c, q] = d;
      const metres = q ? distanceMetres({ lat: c![0], lng: c![1] }, { lat: q[0], lng: q[1] }) : 0;
      return apply({ kind: "circle", center: c!, metres: metres < 100 ? DEFAULT_RADIUS : metres });
    }
    if (d.length < 3) return setTool(null);
    const step = Math.max(1, Math.ceil(d.length / MAX_POINTS));
    apply({ kind: "polygon", points: d.filter((_, i) => i % step === 0).slice(0, MAX_POINTS) });
  };

  return (
    <div className="b-split" aria-busy={pending}>
      <div>
        {items.length ? (
          <div className="list">
            {items.map((c) => (
              <div key={c.id} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(c.id)}>
                <ListingCard c={c} highlight={picked === c.id} />
              </div>
            ))}
          </div>
        ) : (
          <div className="b-empty">
            <b>No checked listings {area ? "inside this area" : "match"}.</b>
            <span className="b-muted">{area ? "Draw a bigger area or clear it." : "Try removing a filter."}</span>
            {area && (
              <button type="button" className="b-btn sm k" onClick={() => apply(null)}>
                Clear area
              </button>
            )}
          </div>
        )}
      </div>
      <div className="mapcol">
        <div className="b-maptools">
          <button type="button" className={`b-btn sm ${tool === "draw" ? "k" : "o2"}`} aria-pressed={tool === "draw"} onClick={() => setTool(tool === "draw" ? null : "draw")}>
            <Icon name="draw" size={15} />
            Draw area
          </button>
          <button type="button" className={`b-btn sm ${tool === "circle" ? "k" : "o2"}`} aria-pressed={tool === "circle"} onClick={() => setTool(tool === "circle" ? null : "circle")}>
            <Icon name="circle" size={15} />
            Radius
          </button>
          {area?.kind === "circle" && (
            <label className="b-sel">
              <span className="b-sr">Radius</span>
              <select value={[...RADII].includes(area.metres as (typeof RADII)[number]) ? area.metres : ""} onChange={(e) => apply({ ...area, metres: Number(e.target.value) })}>
                {!(RADII as readonly number[]).includes(area.metres) && <option value="">{radiusText(area.metres)}</option>}
                {RADII.map((r) => (
                  <option key={r} value={r}>
                    {radiusText(r)}
                  </option>
                ))}
              </select>
              <Icon name="chevd" size={14} />
            </label>
          )}
          {area && (
            <button type="button" className="b-btn sm q" onClick={() => apply(null)}>
              <Icon name="x" size={14} />
              Clear area
            </button>
          )}
          <span className="help" aria-live="polite">
            {tool === "draw" && "Drag on the map to draw around the streets you want."}
            {tool === "circle" && "Press where you want to live and drag out the distance."}
            {!tool && `${points.length} on the map`}
          </span>
        </div>
        <div className="b-mapbox">
          <div ref={box} style={{ position: "absolute", inset: 0 }} role="region" aria-label="Map of results" />
          {tool && ready && <div className="b-drawlayer" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (draft.current = [])} />}
        </div>
      </div>
    </div>
  );
}
