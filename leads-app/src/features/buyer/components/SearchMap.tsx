"use client";

import { LineUtil, latLngBounds, type Map as LeafletMap } from "leaflet";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Circle, MapContainer, Marker, Polygon, Polyline, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import { Icon } from "@/components/ui/Icon";
import { DEFAULT_RADIUS, MAX_POINTS, RADII, areaText, distanceMetres, parseArea, radiusText, searchHref, type Filters, type LatLng, type MapArea } from "../query";
import type { CardListing } from "../types";
import { PinCard, Tiles, clusterIcon, located, priceIcon, shape } from "./mapkit";
import { PlaceSearch } from "./PlaceSearch";

type Tool = "draw" | "circle" | null;

const START: LatLng = [33.6, 73.05];
const MIN_DRAG_PX = 8;
const metresBetween = ([a, b]: LatLng[]) => (a && b ? distanceMetres({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] }) : 0);

/** Frames the chosen area, or every pin. */
function Frame({ points, within }: { points: LatLng[]; within: string | undefined }) {
  const map = useMap();
  useEffect(() => {
    const area = parseArea(within);
    if (area?.kind === "circle") {
      const [lat, lng] = area.center;
      const dLat = area.metres / 111_320;
      const dLng = dLat / Math.cos((lat * Math.PI) / 180);
      map.fitBounds([[lat - dLat, lng - dLng], [lat + dLat, lng + dLng]], { padding: [32, 32] });
    } else if (area) map.fitBounds(latLngBounds(area.points), { padding: [32, 32] });
    else if (points.length) map.fitBounds(latLngBounds(points), { paddingTopLeft: [64, 80], paddingBottomRight: [64, 48], maxZoom: 14 });
  }, [map, points, within]);
  return null;
}

/** Fewer corners, so the area fits in the page address. */
function simplify(map: LeafletMap, points: LatLng[]): LatLng[] {
  const pixels = points.map((p) => map.latLngToContainerPoint(p));
  let kept = pixels;
  for (let tolerance = 3; tolerance < 400; tolerance += 3) {
    kept = LineUtil.simplify(pixels, tolerance);
    if (kept.length <= MAX_POINTS) break;
  }
  return kept.slice(0, MAX_POINTS).map((px) => {
    const { lat, lng } = map.containerPointToLatLng(px);
    return [lat, lng];
  });
}

/** Map of every match with price pins. Search near a place, inside a radius or inside a drawn area. */
export function SearchMap({ city, filters, points }: { city: string; filters: Filters; points: CardListing[] }) {
  const router = useRouter();
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [pending, start] = useTransition();
  const area = parseArea(filters.within);
  const pins = useMemo(() => points.filter(located), [points]);
  const at = useMemo(() => pins.map((p): LatLng => [p.lat, p.lng]), [pins]);

  const apply = (next: MapArea | null) => {
    setTool(null);
    setDraft([]);
    start(() => router.replace(searchHref(city, { ...filters, view: "map", page: 1, within: next ? areaText(next) : undefined }), { scroll: false }));
  };
  const choose = (next: Tool) => {
    map?.closePopup();
    setDraft([]);
    setTool(tool === next ? null : next);
  };

  const spot = (e: React.PointerEvent<HTMLDivElement>): LatLng => {
    const r = e.currentTarget.getBoundingClientRect();
    const { lat, lng } = map!.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]);
    return [lat, lng];
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!map || !e.isPrimary || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraft([spot(e)]);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!map || !draft.length) return;
    const p = spot(e);
    setDraft((d) => (tool === "circle" ? [d[0] ?? p, p] : [...d, p]));
  };
  const onUp = () => {
    setDraft([]);
    if (!map || !draft.length) return;
    const pixels = draft.map((p) => map.latLngToContainerPoint(p));
    const dragged = Math.max(...pixels.map((p) => p.distanceTo(pixels[0]!))) >= MIN_DRAG_PX;
    // a tap sets the usual radius around that spot
    if (tool === "circle") return apply({ kind: "circle", center: draft[0]!, metres: dragged ? metresBetween(draft) : DEFAULT_RADIUS });
    const corners = dragged ? simplify(map, draft) : [];
    if (corners.length >= 3) apply({ kind: "polygon", points: corners });
  };

  const radius = metresBetween(draft);
  const help = tool === "draw" ? "Drag on the map to draw around the streets you want." : tool === "circle" ? (radius ? radiusText(radius) : "Press where you want to live and drag out the distance.") : area ? `${pins.length} ${pins.length === 1 ? "property" : "properties"} in this area` : "";

  return (
    <section className="b-smapbox" aria-label="Map search" aria-busy={pending}>
      <div className="b-maptools">
        <PlaceSearch city={city} onChoose={(p) => apply({ kind: "circle", center: [p.lat, p.lng], metres: DEFAULT_RADIUS })} />
        <button type="button" className={`b-btn ${tool === "draw" ? "k" : "o2"}`} aria-pressed={tool === "draw"} onClick={() => choose("draw")}>
          <Icon name="draw" size={16} />
          Draw area
        </button>
        <button type="button" className={`b-btn ${tool === "circle" ? "k" : "o2"}`} aria-pressed={tool === "circle"} onClick={() => choose("circle")}>
          <Icon name="circle" size={16} />
          Radius
        </button>
        {area?.kind === "circle" && (
          <label className="b-sel">
            <span className="b-sr">Radius</span>
            <select value={area.metres} onChange={(e) => apply({ ...area, metres: Number(e.target.value) })}>
              {[...new Set([...RADII, area.metres])]
                .sort((a, b) => a - b)
                .map((r) => (
                  <option key={r} value={r}>
                    {radiusText(r)}
                  </option>
                ))}
            </select>
            <Icon name="chevd" size={14} />
          </label>
        )}
        {area && (
          <button type="button" className="b-btn o2" onClick={() => apply(null)}>
            <Icon name="x" size={15} strokeWidth={2.4} />
            Clear area
          </button>
        )}
      </div>
      <p className="b-muted" aria-live="polite">
        {help}
      </p>
      <div className="b-smap">
        <MapContainer ref={setMap} center={START} zoom={11} scrollWheelZoom={false} className="b-lf">
          <Tiles />
          <Frame points={at} within={filters.within} />
          {!draft.length && area?.kind === "circle" && <Circle center={area.center} radius={area.metres} pathOptions={shape} />}
          {!draft.length && area?.kind === "polygon" && <Polygon positions={area.points} pathOptions={shape} />}
          {tool === "circle" && radius > 0 && <Circle center={draft[0]!} radius={radius} pathOptions={shape} />}
          {tool === "draw" && draft.length > 1 && <Polyline positions={draft} pathOptions={{ ...shape, weight: 3, fill: false }} />}
          <MarkerClusterGroup maxClusterRadius={50} showCoverageOnHover={false} iconCreateFunction={clusterIcon}>
            {pins.map((p) => (
              <Marker key={p.id} position={[p.lat, p.lng]} icon={priceIcon(p.priceShort)} title={p.title} alt={p.title}>
                <PinCard c={p} />
              </Marker>
            ))}
          </MarkerClusterGroup>
        </MapContainer>
        {tool && map && <div className="b-drawlayer" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDraft([])} />}
      </div>
    </section>
  );
}
