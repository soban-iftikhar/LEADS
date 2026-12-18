"use client";

import { useState } from "react";
import type { Side } from "@/server/modules/admin/duplicates";
import { PhotoSlider } from "./PhotoSlider";

/** One ad: its photos, what it says, and where it lives. */
function Ad({ s, position, onMove }: { s: Side; position?: number; onMove?: (i: number) => void }) {
  return (
    <section className="dv-ad" aria-label={`${s.portal} ad`}>
      <PhotoSlider photos={s.photos} label={`${s.portal} ad`} position={position} onMove={onMove} />
      <div className="dv-cap">
        <span className={`dv-portal p-${s.platform}`}>{s.portal}</span>
        <b>{s.title}</b>
        {s.description && <p>{s.description}</p>}
        {s.host && (
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            Open ad on {s.host} ↗
          </a>
        )}
      </div>
    </section>
  );
}

/**
 * The two ads next to each other. Together (the default), one arrow moves both, so photo 1 sits
 * beside photo 1, photo 2 beside photo 2; off, each slider moves on its own.
 */
export function SideBySide({ a, b }: { a: Side; b: Side }) {
  const [together, setTogether] = useState(true);
  const [position, setPosition] = useState(0);
  const most = Math.max(a.photos.length, b.photos.length);
  const move = (i: number) => setPosition(((i % most) + most) % most);
  const shared = together ? { position, onMove: move } : {};
  return (
    <>
      <div className="dv-sync">
        <label>
          <input className="cbx" type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} />
          Move both photo sets together
        </label>
        {together && most > 1 && (
          <span className="dv-step">
            Photo {(position % most) + 1} of {most}
          </span>
        )}
      </div>
      <div className="dv-photos">
        <Ad s={a} {...shared} />
        <Ad s={b} {...shared} />
      </div>
    </>
  );
}
