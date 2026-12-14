"use client";

import "leaflet/dist/leaflet.css";
import { divIcon, type DivIcon } from "leaflet";
import Image from "next/image";
import Link from "next/link";
import { Popup, TileLayer, useMap } from "react-leaflet";
import { Icon } from "@/components/ui/Icon";
import { ICONS, type IconName } from "@/components/ui/icons";
import type { CardListing } from "../types";

// Pins, clusters, tiles and the pin card: one look for the search map and the property map.
// Loaded in the browser only (leaflet needs `window`).

/** A listing that has a place on the map. */
export type Located = CardListing & { lat: number; lng: number };
export const located = (c: CardListing): c is Located => c.lat !== null && c.lng !== null;

export const shape = { color: "#141413", weight: 1.5, fillColor: "#141413", fillOpacity: 0.06, interactive: false } as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (icon: IconName, size: number) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`;

const memo = new Map<string, DivIcon>();
function cachedIcon(key: string, make: () => DivIcon): DivIcon {
  const hit = memo.get(key) ?? make();
  memo.set(key, hit);
  return hit;
}

// Marks have no size of their own: CSS centres them on the point, so a label can be any width.
const at = (className: string, html: string, popup: number) => divIcon({ className, html, iconSize: [0, 0], popupAnchor: [0, popup] });

/** A listing: its price in a small label that points at the place. */
export const priceIcon = (label: string) => cachedIcon(`price:${label}`, () => at("b-mprice", `<span>${esc(label)}</span>`, -34));

/** The property the page is about. */
export const homeIcon = () => cachedIcon("home", () => at("b-mhome", `<span>${svg("home", 18)}</span>`, -24));

/** A nearby place. One quiet style for every group: the icon says what it is. */
export const placeIcon = (icon: IconName) => cachedIcon(`place:${icon}`, () => at("b-mplace", `<span>${svg(icon, 16)}</span>`, -16));

export const clusterIcon = (group: { getChildCount: () => number }) => at("b-mcluster", `<span>${group.getChildCount()}</span>`, 0);

export function Tiles() {
  // the street map's colours are toned down in CSS (.b-tiles), so prices and places stand out
  return <TileLayer className="b-tiles" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />;
}

/** The card above a listing's pin. */
export function PinCard({ c }: { c: CardListing }) {
  return (
    <Popup className="b-mcard" closeButton={false} minWidth={256} maxWidth={256} autoPanPadding={[24, 24]}>
      <PinCardBody c={c} />
    </Popup>
  );
}

function PinCardBody({ c }: { c: CardListing }) {
  const map = useMap();
  return (
    <article>
      <Link href={c.href} tabIndex={-1} aria-hidden="true" className="im">
        {c.image && <Image src={c.image} alt="" fill sizes="256px" />}
      </Link>
      <div className="tx">
        <b>{c.priceText}</b>
        <Link href={c.href}>{c.title}</Link>
        <span>{c.facts.map((f) => f.text).join(" · ")}</span>
      </div>
      <button type="button" onClick={() => map.closePopup()} aria-label="Close">
        <Icon name="x" size={15} strokeWidth={2.4} />
      </button>
    </article>
  );
}
