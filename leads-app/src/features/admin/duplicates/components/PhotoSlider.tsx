"use client";

import { type KeyboardEvent, type TouchEvent, useRef, useState } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";

const SWIPE_PX = 40;

type Props = {
  photos: string[];
  label: string;
  /** Given with onMove, the slider follows this position (the side-by-side compare); the photo shown is position mod its count. */
  position?: number;
  onMove?: (position: number) => void;
};

/** One ad's photos as a carousel: one at a time, with arrows, swipe, the arrow keys and a dot per photo. */
export function PhotoSlider({ photos: all, label, position, onMove }: Props) {
  const [own, setOwn] = useState(0);
  // a photo the portal no longer serves is dropped, so a dead link never shows as a blank frame
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const photos = all.filter((src) => !broken.has(src));
  const drop = (src: string) => setBroken((s) => new Set(s).add(src));
  const touch = useRef<number | null>(null);
  const count = photos.length;
  const led = position !== undefined && !!onMove;
  const at = count ? (((led ? position : own) % count) + count) % count : 0;
  const setAt = (i: number) => (led ? onMove(i) : setOwn(i));
  // led: a step moves the shared position, so both sliders stay on the same photo number
  const go = (i: number) => (led ? onMove(position + (i - at)) : setOwn((i + count) % count));

  if (count === 0) {
    return (
      <div className="ps-none">
        <Icon name="img" size={26} />
        No photos on this ad
      </div>
    );
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      go(at + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  const onTouchEnd = (e: TouchEvent) => {
    const x0 = touch.current;
    const x1 = e.changedTouches[0]?.clientX;
    touch.current = null;
    if (x0 == null || x1 == null || Math.abs(x1 - x0) < SWIPE_PX) return;
    go(at + (x1 < x0 ? 1 : -1));
  };

  return (
    <div className="ps" role="group" aria-roledescription="carousel" aria-label={`${label} photos`} tabIndex={0} onKeyDown={onKey}>
      <div className="ps-main" onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)} onTouchEnd={onTouchEnd}>
        {/* photos come from the portals' own image hosts, so they can't go through next/image */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={photos[at]} src={photos[at]} alt={`${label}, photo ${at + 1} of ${count}`} referrerPolicy="no-referrer" onError={() => drop(photos[at]!)} />
        {count > 1 && (
          <>
            <button type="button" className="ps-nav prev" onClick={() => go(at - 1)} aria-label="Previous photo">
              <Icon name="back" size={18} strokeWidth={2.4} />
            </button>
            <button type="button" className="ps-nav next" onClick={() => go(at + 1)} aria-label="Next photo">
              <Icon name="next" size={18} strokeWidth={2.4} />
            </button>
          </>
        )}
        <span className="ps-count" aria-live="polite">
          {at + 1} / {count}
        </span>
      </div>
      {count > 1 && (
        <div className="ps-dots">
          {photos.map((src, i) => (
            <button key={src} type="button" className={cx("ps-dot", i === at && "on")} onClick={() => setAt(i)} aria-label={`Photo ${i + 1}`} aria-current={i === at ? "true" : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
