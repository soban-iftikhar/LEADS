"use client";

import "leaflet/dist/leaflet.css";
import {
  divIcon,
  point,
  popup,
  type DivIcon,
  type LatLng,
  type Point,
  type Popup as LeafletPopup,
  type PopupEvent,
  type LeafletMouseEvent,
  type Marker as LeafletMarker,
} from "leaflet";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Marker, Popup, TileLayer, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import { Icon } from "@/components/ui/Icon";
import { ICONS, type IconName } from "@/components/ui/icons";
import type { CardListing } from "../types";

// Pins, clusters, tiles and the pin card: one look for the search map and the property map.
// Loaded in the browser only (leaflet needs `window`).

/** A listing that has a place on the map. */
export type Located = CardListing & { lat: number; lng: number };
export const located = (c: CardListing): c is Located =>
  c.lat !== null && c.lng !== null;

export const shape = {
  color: "var(--b-mark)",
  weight: 1.5,
  fillColor: "var(--b-mark)",
  fillOpacity: 0.06,
  interactive: false,
} as const;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (icon: IconName, size: number) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`;

const memo = new Map<string, DivIcon>();
function cachedIcon(key: string, make: () => DivIcon): DivIcon {
  const hit = memo.get(key) ?? make();
  memo.set(key, hit);
  return hit;
}

// Marks have no size of their own: CSS centres them on the point, so a label can be any width.
const at = (className: string, html: string, popup: number) =>
  divIcon({ className, html, iconSize: [0, 0], popupAnchor: [0, popup] });

/** The property the page is about. */
export const homeIcon = () =>
  cachedIcon("home", () =>
    at("b-mhome", `<span>${svg("home", 18)}</span>`, -24),
  );

/** Close in, a listing shows as a small card: photo, price and its facts. */
const miniIcon = (c: CardListing) =>
  cachedIcon(`mini:${c.id}`, () =>
    at(
      "b-mmini",
      `<span>${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : "<i></i>"}<em><b>${esc(c.priceShort)}</b><small>${esc(c.facts.map((f) => f.text).join(" · "))}</small></em></span>`,
      -78,
    ),
  );

/** A nearby place, in its group's colour; the icon says what it is. */
export const placeIcon = (icon: IconName, color: string) =>
  cachedIcon(`place:${icon}:${color}`, () =>
    at(
      "b-mplace",
      `<span style="background:${color}">${svg(icon, 15)}</span>`,
      -16,
    ),
  );

export const clusterIcon = (group: { getChildCount: () => number }) =>
  at("b-mcluster", `<span>${group.getChildCount()}</span>`, 0);

/** How long the pointer may be off a mark (on its way to the card above it) before the card closes. */
const LEAVE_MS = 220;

/** A row per listing in a group's preview, at most this many. */
const GROUP_ROWS = 4;

/** The part of a marker group (leaflet.markercluster) this file uses. */
type Group = {
  getLatLng: () => LatLng;
  getAllChildMarkers: () => LeafletMarker[];
};

function groupHtml(items: Located[]): string {
  const rows = items
    .slice(0, GROUP_ROWS)
    .map(
      (c) =>
        `<a class="row" href="${esc(c.href)}">${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : "<i></i>"}<span><b>PKR ${esc(c.priceShort)}</b><small>${esc(c.title)}</small><small>${esc(c.facts.map((f) => f.text).join(" · "))}</small></span></a>`,
    )
    .join("");
  const more =
    items.length > GROUP_ROWS
      ? `<p>+${items.length - GROUP_ROWS} more. Click the group to see them all.</p>`
      : "<p>Click the group to zoom in.</p>";
  return `<div class="b-mgroup"><h4>${items.length} properties here</h4>${rows}${more}</div>`;
}

/**
 * Listings on a map, always as mini cards (photo, price, facts), grouped where they crowd.
 * Pointing at a card shows the full card above it; clicking it opens the property.
 * Pointing at a group previews what is in it; clicking it zooms in until the cards come apart.
 */
export function ListingMarkers({ items }: { items: Located[] }) {
  const map = useMap();
  const router = useRouter();
  const byMarker = useRef(new Map<LeafletMarker, Located>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // one card or preview open at a time; it stays while the pointer is on it
  const hold = () => clearTimeout(timer.current);
  const leave = () => {
    hold();
    timer.current = setTimeout(() => map.closePopup(), LEAVE_MS);
  };
  useEffect(() => {
    const pane = map.getPane("popupPane");
    pane?.addEventListener("pointerenter", hold, true);
    pane?.addEventListener("pointerleave", leave, true);
    return () => {
      hold();
      pane?.removeEventListener("pointerenter", hold, true);
      pane?.removeEventListener("pointerleave", leave, true);
    };
    // hold and leave only touch refs and the map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const groupPreview = (e: LeafletMouseEvent) => {
    hold();
    // a group event carries the group it happened on
    const group: Group = (e as unknown as { layer: Group }).layer;
    const inside = group
      .getAllChildMarkers()
      .flatMap((m): Located[] => {
        const c = byMarker.current.get(m);
        return c ? [c] : [];
      })
      .sort((a: Located, b: Located) => a.price - b.price);
    if (!inside.length) return;
    popup({
      className: "b-mtip b-mgrouptip",
      closeButton: false,
      offset: [0, -14],
      autoPan: false,
      maxWidth: 300,
      minWidth: 280,
    })
      .setLatLng(group.getLatLng())
      .setContent(groupHtml(inside))
      .openOn(map);
  };

  return (
    <MarkerClusterGroup
      maxClusterRadius={110}
      showCoverageOnHover={false}
      spiderfyOnMaxZoom
      iconCreateFunction={clusterIcon}
      onMouseOver={groupPreview}
      onMouseOut={leave}
      onClick={() => map.closePopup()}
    >
      {items.map((c) => (
        <Marker
          key={c.id}
          ref={(m) => {
            if (m) byMarker.current.set(m, c);
          }}
          position={[c.lat, c.lng]}
          icon={miniIcon(c)}
          title={c.title}
          alt={c.title}
          eventHandlers={{
            mouseover: (e) => {
              hold();
              (e.target as LeafletMarker).openPopup();
            },
            mouseout: leave,
            click: () => router.push(c.href),
            keypress: (e) =>
              (e.originalEvent as KeyboardEvent).key === "Enter" &&
              router.push(c.href),
          }}
        >
          <PinCard c={c} />
        </Marker>
      ))}
    </MarkerClusterGroup>
  );
}

/** Room kept between a card and the map's edge, in pixels. */
const EDGE = 10;
/** How far below its point a card starts when it opens downwards (clears a pin or a group badge). */
const BELOW = 26;

/**
 * Keeps every card that opens on the map inside it: above its point when there is room, below
 * when there is not, and moved sideways at the left and right edges. Put once in a map.
 */
export function FitPopups() {
  const map = useMap();
  useEffect(() => {
    const base = new WeakMap<LeafletPopup, Point>();
    const fit = (e: PopupEvent) => {
      const p = e.popup;
      const el = p.getElement();
      const at = p.getLatLng();
      if (!el || !at) return;
      // start from where the card would normally open (above its point), then measure it
      const start = base.get(p) ?? point(p.options.offset ?? [0, 7]);
      base.set(p, start);
      p.options.offset = start;
      p.update();
      const box = map.getContainer().getBoundingClientRect();
      const card = el.getBoundingClientRect();
      const pt = map.latLngToContainerPoint(at);
      const top = card.top - box.top;
      const left = card.left - box.left;
      // not enough room above but enough below: open under the point instead
      const down = top < EDGE && pt.y + BELOW + card.height + EDGE <= box.height;
      const dy = down ? pt.y + BELOW - top : 0;
      const dx = Math.max(0, EDGE - left) - Math.max(0, left + card.width - (box.width - EDGE));
      el.classList.toggle("b-pop-below", down);
      el.classList.toggle("b-pop-shifted", dx !== 0);
      if (!dx && !dy) return;
      p.options.offset = point(start.x + dx, start.y + dy);
      p.update();
    };
    map.on("popupopen", fit);
    return () => {
      map.off("popupopen", fit);
    };
  }, [map]);
  return null;
}

export function Tiles() {
  // the street map's colours are toned down in CSS (.b-tiles), so prices and places stand out
  return (
    <TileLayer
      className="b-tiles"
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      maxZoom={19}
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    />
  );
}

/** The card above a listing's pin. */
export function PinCard({ c }: { c: CardListing }) {
  return (
    <Popup
      className="b-mcard"
      closeButton={false}
      minWidth={256}
      maxWidth={256}
      autoPan={false}
    >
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
