"use client";

import { latLngBounds } from "leaflet";
import { useEffect } from "react";
import { Circle, MapContainer, Marker, Popup, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import type { IconName } from "@/components/ui/icons";
import { distanceText } from "../query";
import type { NearbyPlace } from "../types";
import { PinCard, Tiles, clusterIcon, homeIcon, placeIcon, priceIcon, shape, type Located } from "./mapkit";

export type PlaceLayer = { key: string; label: string; icon: IconName; places: NearbyPlace[] };

const AREA_METRES = 500;

/** Frames the group just chosen together with the property. */
function Focus({ home, places }: { home: [number, number]; places: NearbyPlace[] | null }) {
  const map = useMap();
  const [lat, lng] = home;
  useEffect(() => {
    if (places?.length) map.flyToBounds(latLngBounds([[lat, lng], ...places.map((p): [number, number] => [p.lat, p.lng])]), { padding: [48, 48], maxZoom: 16, duration: 0.8 });
  }, [map, places, lat, lng]);
  return null;
}

/** The property, other homes for sale around it and what is nearby, each with its own mark. */
export function LocationMap({ lat, lng, exact, layers, homes, focus }: { lat: number; lng: number; exact: boolean; layers: PlaceLayer[]; homes: Located[]; focus: NearbyPlace[] | null }) {
  return (
    <div className="b-lmap">
      <MapContainer center={[lat, lng]} zoom={exact ? 15 : 14} scrollWheelZoom={false} className="b-lf">
        <Tiles />
        <Focus home={[lat, lng]} places={focus} />
        {!exact && <Circle center={[lat, lng]} radius={AREA_METRES} pathOptions={shape} />}
        <MarkerClusterGroup maxClusterRadius={40} showCoverageOnHover={false} iconCreateFunction={clusterIcon}>
          {homes.map((c) => (
            <Marker key={c.id} position={[c.lat, c.lng]} icon={priceIcon(c.priceShort)} title={c.title} alt={c.title}>
              <PinCard c={c} />
            </Marker>
          ))}
        </MarkerClusterGroup>
        {layers.flatMap((l) =>
          l.places.map((p) => (
            <Marker key={`${l.key}:${p.id}`} position={[p.lat, p.lng]} icon={placeIcon(l.icon)} title={p.name} alt={`${l.label}: ${p.name}`}>
              <Popup className="b-mtip" closeButton={false} minWidth={180} maxWidth={260}>
                <b>{p.name}</b>
                {p.sub && <span>{p.sub}</span>}
                <span>
                  {distanceText(p.metres)} away ·{" "}
                  <a href={`https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${p.lat},${p.lng}`} target="_blank" rel="noopener noreferrer">
                    Directions
                  </a>
                </span>
              </Popup>
            </Marker>
          )),
        )}
        <Marker position={[lat, lng]} icon={homeIcon()} title="This property" alt="This property" interactive={false} zIndexOffset={2000} />
      </MapContainer>
    </div>
  );
}
