"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import { phoneE164 } from "../format";
import { useBuyer } from "./BuyerProvider";
import { useContact } from "./ContactProvider";
import { useFocusTrap } from "./useFocusTrap";

type Photo = { url: string; alt: string };
export type GalleryInfo = { title: string; priceText: string; specs: string[] };

const SIDE = 3;
const SWIPE_PX = 50;

/** First tab: a large photo with three beside it. Opens every photo in a grid, or one at a time. */
export function Gallery({ photos, info }: { photos: Photo[]; info: GalleryInfo }) {
  const [open, setOpen] = useState<number | "grid" | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const [first, ...rest] = photos;
  if (!first) {
    return (
      <div className="b-mosaic one">
        <div className="b-nophoto">
          <Icon name="img" size={28} />
          No photos yet
        </div>
      </div>
    );
  }
  const side = rest.slice(0, SIDE);
  const more = photos.length - 1 - side.length;
  return (
    <>
      <div className={`b-mosaic n${side.length}`}>
        <button type="button" className="big" onClick={() => setOpen(0)} aria-label="Open photo 1">
          <Image src={first.url} alt={first.alt} fill priority sizes="(max-width: 860px) 100vw, 900px" />
        </button>
        {side.map((p, i) => {
          const last = more > 0 && i === side.length - 1;
          return (
            <button key={p.url} type="button" onClick={() => setOpen(last ? "grid" : i + 1)} aria-label={last ? `Show all ${photos.length} photos` : `Open photo ${i + 2}`}>
              <Image src={p.url} alt={p.alt} fill sizes="(max-width: 860px) 33vw, 320px" />
              {last && (
                <span className="more">
                  <b>+{more}</b>
                  Show all
                </span>
              )}
            </button>
          );
        })}
        <button type="button" className="b-gpill all" onClick={() => setOpen("grid")}>
          <Icon name="img" size={15} strokeWidth={2.2} />
          {photos.length} {photos.length === 1 ? "photo" : "photos"}
        </button>
      </div>
      {open !== null && createPortal(<Photos photos={photos} info={info} at={open} show={setOpen} close={close} />, document.body)}
    </>
  );
}

/** Full-screen photos: the grid of all of them, or one with its thumbnails. Price and contact stay at the bottom. */
function Photos({ photos, info, at, show, close }: { photos: Photo[]; info: GalleryInfo; at: number | "grid"; show: (at: number | "grid") => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  useFocusTrap(box, true, close);
  const one = at === "grid" ? null : at;
  const photo = one === null ? undefined : photos[one];
  const count = photos.length;

  useEffect(() => {
    if (one === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") show((one - 1 + count) % count);
      if (e.key === "ArrowRight") show((one + 1) % count);
    };
    document.addEventListener("keydown", onKey);
    strip.current?.children[one]?.scrollIntoView({ block: "nearest", inline: "center" });
    return () => document.removeEventListener("keydown", onKey);
  }, [one, count, show]);

  return (
    <div ref={box} className="b-light" role="dialog" aria-modal="true" aria-label={`Photos of ${info.title}`}>
      <header>
        {photo ? (
          <button type="button" className="b-btn ghost sm" onClick={() => show("grid")}>
            <Icon name="tiles" size={16} />
            See all
          </button>
        ) : (
          <h2>
            All photos <span>({count})</span>
          </h2>
        )}
        {one !== null && (
          <span className="count" aria-live="polite">
            {one + 1} / {count}
          </span>
        )}
        <button type="button" className="b-ib round" onClick={close} aria-label="Close photos">
          <Icon name="x" size={18} strokeWidth={2.4} />
        </button>
      </header>

      {photo && one !== null ? (
        <>
          <div
            className="stage"
            onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              const from = touch.current;
              const to = e.changedTouches[0]?.clientX;
              touch.current = null;
              if (from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
              show((one + (to < from ? 1 : -1) + count) % count);
            }}
          >
            <Image key={photo.url} src={photo.url} alt={photo.alt} fill sizes="100vw" />
            {count > 1 && (
              <>
                <button type="button" className="b-garrow" style={{ left: 20 }} onClick={() => show((one - 1 + count) % count)} aria-label="Previous photo">
                  <Icon name="back" size={20} strokeWidth={2.4} />
                </button>
                <button type="button" className="b-garrow" style={{ right: 20 }} onClick={() => show((one + 1) % count)} aria-label="Next photo">
                  <Icon name="next" size={20} strokeWidth={2.4} />
                </button>
              </>
            )}
          </div>
          {count > 1 && (
            <div ref={strip} className="b-thumbs">
              {photos.map((p, n) => (
                <button key={p.url} type="button" onClick={() => show(n)} aria-label={`Photo ${n + 1}`} aria-current={n === one ? "true" : undefined}>
                  <Image src={p.url} alt="" fill sizes="112px" />
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="grid">
          {photos.map((p, n) => (
            <button key={p.url} type="button" onClick={() => show(n)} aria-label={`Open photo ${n + 1}`}>
              <Image src={p.url} alt={p.alt} fill sizes="(max-width: 860px) 50vw, 33vw" />
            </button>
          ))}
        </div>
      )}
      <PhotosBar info={info} close={close} />
    </div>
  );
}

function PhotosBar({ info, close }: { info: GalleryInfo; close: () => void }) {
  const { live, revealed, busy, contact } = useContact();
  const { state } = useBuyer();
  const ask = (kind: "number" | "whatsapp") => {
    if (!state.verified) close(); // the phone check opens on the page itself
    contact(kind);
  };
  return (
    <footer>
      <div className="what">
        <b>{info.title}</b>
        <span>{info.specs.join(" · ")}</span>
      </div>
      <b className="price">{info.priceText}</b>
      {live && (
        <div className="acts">
          {revealed ? (
            <a className="b-btn" href={`tel:${phoneE164(revealed.phone)}`}>
              {revealed.phoneLocal}
            </a>
          ) : (
            <button type="button" className="b-btn" onClick={() => ask("number")} disabled={busy !== null}>
              <Icon name="phone" size={17} strokeWidth={2.2} />
              Call
            </button>
          )}
          <button type="button" className="b-btn y" onClick={() => ask("whatsapp")} disabled={busy !== null}>
            <Icon name="whatsapp" size={18} strokeWidth={2.2} />
            WhatsApp
          </button>
        </div>
      )}
    </footer>
  );
}
