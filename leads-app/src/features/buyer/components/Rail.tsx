"use client";

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** A row of cards that scrolls sideways: arrows on desktop, a swipe on phones, ← → on the keyboard. */
export function Rail({ label, head, actions, below, children }: { label: string; head: ReactNode; actions?: ReactNode; below?: ReactNode; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () => setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    el.addEventListener("scroll", update, { passive: true });
    const sizes = new ResizeObserver(update); // also runs once at the start
    sizes.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      sizes.disconnect();
    };
  }, []);

  const page = useCallback((dir: 1 | -1) => {
    const el = track.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: calm ? "auto" : "smooth" });
  }, []);

  return (
    <>
      <div className="b-sh">
        {head}
        <div className="b-row" style={{ gap: 16 }}>
          {actions}
          {!(edge.start && edge.end) && (
            <span className="b-arrows">
              <button type="button" onClick={() => page(-1)} disabled={edge.start} aria-label={`Previous: ${label}`}>
                <Icon name="back" size={18} strokeWidth={2.4} />
              </button>
              <button type="button" onClick={() => page(1)} disabled={edge.end} aria-label={`Next: ${label}`}>
                <Icon name="next" size={18} strokeWidth={2.4} />
              </button>
            </span>
          )}
        </div>
      </div>
      {below}
      <ul
        ref={track}
        className="b-rail"
        aria-label={label}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
          e.preventDefault();
          page(e.key === "ArrowRight" ? 1 : -1);
        }}
      >
        {Children.map(children, (child) => (
          <li>{child}</li>
        ))}
      </ul>
    </>
  );
}
