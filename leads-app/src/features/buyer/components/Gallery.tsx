"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useFocusTrap } from "./useFocusTrap";

type Photo = { url: string; alt: string };

function Arrows({ go }: { go: (by: number) => void }) {
  return (
    <>
      <button type="button" className="b-garrow" style={{ left: 16 }} onClick={() => go(-1)} aria-label="Previous photo">
        <Icon name="back" size={18} strokeWidth={2.4} />
      </button>
      <button type="button" className="b-garrow" style={{ right: 16 }} onClick={() => go(1)} aria-label="Next photo">
        <Icon name="next" size={18} strokeWidth={2.4} />
      </button>
    </>
  );
}

/** Photos tab (DESIGN_GUIDE 7.3): large photo, arrows, thumbnails and a full-screen view with ← → keys. */
export function Gallery({ photos }: { photos: Photo[] }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const light = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const go = useCallback((by: number) => setI((n) => (n + by + photos.length) % photos.length), [photos.length]);
  useFocusTrap(light, open, close);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, go]);

  const photo = photos[i];
  if (!photo) {
    return (
      <div className="b-gal">
        <div className="b-nophoto">
          <Icon name="img" size={28} />
          No photos yet
        </div>
      </div>
    );
  }
  const many = photos.length > 1;
  const count = `Photo ${i + 1} of ${photos.length}`;

  return (
    <>
      <div className="b-gal">
        <Image src={photo.url} alt={photo.alt} fill priority sizes="(max-width: 860px) 100vw, 900px" />
        <button type="button" className="zoom" onClick={() => setOpen(true)} aria-label="Enlarge photo" />
        <span className="b-gpill" style={{ position: "absolute", top: 16, right: 16, pointerEvents: "none" }}>
          <Icon name="expand" size={14} strokeWidth={2.4} />
          Enlarge photo
        </span>
        <span className="b-gpill" style={{ position: "absolute", left: 16, bottom: 16, pointerEvents: "none" }} aria-live="polite">
          {count}
        </span>
        {many && <Arrows go={go} />}
      </div>
      {many && (
        <div className="b-thumbs">
          {photos.map((p, n) => (
            <button key={p.url} type="button" onClick={() => setI(n)} aria-label={`Photo ${n + 1}`} aria-current={n === i ? "true" : undefined}>
              <Image src={p.url} alt="" fill sizes="112px" />
            </button>
          ))}
        </div>
      )}
      {open && (
        <div ref={light} className="b-light" role="dialog" aria-modal="true" aria-label="Photos">
          <button type="button" className="b-ib round close" onClick={close} aria-label="Close">
            <Icon name="x" size={18} strokeWidth={2.4} />
          </button>
          <div className="stage">
            <Image src={photo.url} alt={photo.alt} fill sizes="100vw" />
            {many && <Arrows go={go} />}
          </div>
          <span className="b-gpill" style={{ alignSelf: "center" }}>
            {count}
          </span>
        </div>
      )}
    </>
  );
}
