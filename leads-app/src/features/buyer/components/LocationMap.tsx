"use client";

import { latLngBounds, type LeafletEventHandlerFnMap, type Marker as LeafletMarker } from "leaflet";
import { useEffect } from "react";
import { Circle, MapContainer, Marker, Popup, useMap } from "react-leaflet";
import type { IconName } from "@/components/ui/icons";
import { distanceText } from "../query";
import type { NearbyPlace } from "../types";
import { FitPopups, ListingMarkers, Tiles, homeIcon, placeIcon, shape, type Located } from "./mapkit";

export type PlaceLayer = { key: string; label: string; icon: IconName; color: string; places: NearbyPlace[] };

const AREA_METRES = 500;

// a place's name and distance show while the pointer is on it; a click keeps them open
const showOnHover: LeafletEventHandlerFnMap = {
  mouseover: (e) => (e.target as LeafletMarker).openPopup(),
  mouseout: (e) => {
    const m = e.target as LeafletMarker;
    // a moment to reach the card, e.g. for its Directions link
    setTimeout(() => {
      if (!m.getPopup()?.getElement()?.matches(":hover")) m.closePopup();
    }, 250);
  },
};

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
        <FitPopups />
        <Focus home={[lat, lng]} places={focus} />
        {!exact && <Circle center={[lat, lng]} radius={AREA_METRES} pathOptions={shape} />}
        <ListingMarkers items={homes} />
        {layers.flatMap((l) =>
          l.places.map((p) => (
            <Marker key={`${l.key}:${p.id}`} position={[p.lat, p.lng]} icon={placeIcon(l.icon, l.color)} title={p.name} alt={`${l.label}: ${p.name}`} eventHandlers={showOnHover}>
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
