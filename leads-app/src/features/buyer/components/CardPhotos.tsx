"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

const EVERY_MS = 4000;
const SIZES = "(max-width: 640px) 90vw, (max-width: 1000px) 46vw, 430px";

/**
 * A card's photos, edge to edge: swipe, use the arrows or the dots, or let them move on by
 * themselves while the card is on screen. They stop while the pointer or focus is on the card,
 * and never move by themselves for people who ask for less motion. A tap on a photo opens the listing.
 */
export function CardPhotos({ href, title, images, priority }: { href: string; title: string; images: string[]; priority: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  // photos after the first load once the card is near the screen
  const [warm, setWarm] = useState(false);
  const many = images.length > 1;

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const n = (i + images.length) % images.length;
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };

  useEffect(() => {
    const el = track.current;
    if (!el || !many) return;
    const io = new IntersectionObserver(([e]) => {
      setSeen(e!.isIntersecting);
      if (e!.isIntersecting) setWarm(true);
    }, { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [many]);

  useEffect(() => {
    if (!many || held || !seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => go(at + 1), EVERY_MS);
    return () => clearInterval(t);
    // go only reads the ref and the photo count
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [many, held, seen, at]);

  const onScroll = () => {
    const el = track.current;
    if (el) setAt(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <div
      className="ph"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onTouchStart={() => setHeld(true)}
    >
      <div ref={track} className="trk" onScroll={onScroll}>
        {images.map((src, i) => (
          <Link key={src} href={href} tabIndex={-1} aria-hidden={i !== at} className="sl">
            {(i === 0 || warm) && <Image src={src} alt={i === 0 ? title : ""} fill sizes={SIZES} priority={priority && i === 0} />}
          </Link>
        ))}
      </div>
      {many && (
        <>
          <button type="button" className="nav prev" onClick={() => go(at - 1)} aria-label={`Previous photo of ${title}`}>
            <Icon name="chev" size={16} strokeWidth={2.6} />
          </button>
          <button type="button" className="nav next" onClick={() => go(at + 1)} aria-label={`Next photo of ${title}`}>
            <Icon name="chev" size={16} strokeWidth={2.6} />
          </button>
          <div className="dots" aria-hidden="true">
            {images.map((src, i) => (
              <i key={src} className={i === at ? "on" : undefined} />
            ))}
          </div>
          <span className="b-sr" aria-live="polite">{held ? `Photo ${at + 1} of ${images.length}` : ""}</span>
        </>
      )}
    </div>
  );
}
