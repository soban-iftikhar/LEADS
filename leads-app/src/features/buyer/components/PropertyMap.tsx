"use client";

import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import { useEffect, useRef, useState } from "react";
import type { NearbyPlace } from "../types";

type Leaflet = typeof import("leaflet");

const HOME = '<svg width="40" height="48" viewBox="0 0 40 48" aria-hidden="true"><path d="M20 46S4 30 4 18a16 16 0 0 1 32 0c0 12-16 28-16 28z" fill="#F2C230" stroke="#141413" stroke-width="2.5"/><path d="M12 19l8-7 8 7M14.5 17.5V25h11v-7.5" fill="none" stroke="#141413" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The property's map: a yellow pin (a soft circle when only the area is known) and numbered nearby places. */
export function PropertyMap({ lat, lng, exact, places, picked, onPick }: { lat: number; lng: number; exact: boolean; places: NearbyPlace[]; picked: string | null; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const lf = useRef<Leaflet | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const pins = useRef(new Map<string, Marker>());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const numbered = pins.current;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !box.current) return;
      const m = L.map(box.current, { scrollWheelZoom: false }).setView([lat, lng], exact ? 16 : 14);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      if (!exact) L.circle([lat, lng], { radius: 500, color: "#141413", weight: 1.5, dashArray: "5 6", fillColor: "#F2C230", fillOpacity: 0.15, interactive: false }).addTo(m);
      L.marker([lat, lng], { icon: L.divIcon({ className: "b-lf-home", html: HOME, iconSize: [40, 48], iconAnchor: [20, 46] }), title: "This property", keyboard: false, zIndexOffset: 1000 }).addTo(m);
      layer.current = L.layerGroup().addTo(m);
      lf.current = L;
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      numbered.clear();
      setReady(false);
    };
  }, [lat, lng, exact]);

  useEffect(() => {
    const L = lf.current;
    const m = map.current;
    if (!ready || !L || !m) return;
    layer.current?.clearLayers();
    pins.current.clear();
    places.forEach((p, i) => {
      const marker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "b-lf-num", html: `<span>${i + 1}</span>`, iconSize: [28, 28] }), title: p.name })
        .on("click", () => onPick(p.id))
        .addTo(layer.current!);
      pins.current.set(p.id, marker);
    });
    if (places.length) m.fitBounds(L.latLngBounds([[lat, lng], ...places.map((p) => [p.lat, p.lng] as [number, number])]), { padding: [40, 40], maxZoom: 16 });
    else m.setView([lat, lng], exact ? 16 : 14);
  }, [ready, places, lat, lng, exact, onPick]);

  useEffect(() => {
    pins.current.forEach((marker, id) => marker.getElement()?.classList.toggle("on", id === picked));
    const at = picked ? pins.current.get(picked)?.getLatLng() : null;
    if (at) map.current?.panTo(at);
  }, [picked, ready, places]);

  return (
    <div className="b-lmap">
      <div ref={box} style={{ position: "absolute", inset: 0 }} role="region" aria-label="Map of the property" />
    </div>
  );
}
