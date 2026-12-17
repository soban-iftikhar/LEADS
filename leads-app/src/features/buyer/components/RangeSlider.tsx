"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { GAP, rangeText, valueAt, type Scale } from "../range";

type Thumb = "lo" | "hi";
type Props = {
  label: string;
  /** What the field says before it is touched, and when both handles sit at the ends: "Any budget". */
  any: string;
  scale: Scale;
  lo: number;
  hi: number;
  /** False until the visitor moves a handle: the range then only guides and filters nothing. */
  touched: boolean;
  onChange: (lo: number, hi: number) => void;
  onReset: () => void;
  /** Shown right after the name (the size unit picker). */
  extra?: ReactNode;
  className?: string;
};

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Two-handle range slider. Drag a handle, or press anywhere on the track and the nearer handle jumps
 * there and follows the pointer. Positions are continuous (0 to 1) and the scale turns them into tidy
 * numbers, so values change smoothly instead of hopping between fixed stops. Keyboard: arrows move
 * 2% (Shift or Page keys 10%), Home and End go to the ends. A handle at an end means no limit.
 */
export function RangeSlider({ label, any, scale, lo, hi, touched, onChange, onReset, extra, className }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<Record<Thumb, HTMLDivElement | null>>({ lo: null, hi: null });
  const [drag, setDrag] = useState<Thumb | null>(null);

  const posAt = (x: number) => {
    const r = track.current?.getBoundingClientRect();
    return r && r.width ? clamp01((x - r.left) / r.width) : 0;
  };
  const move = (which: Thumb, t: number) => (which === "lo" ? onChange(Math.min(clamp01(t), hi - GAP), hi) : onChange(lo, Math.max(clamp01(t), lo + GAP)));

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const t = posAt(e.clientX);
    const dLo = Math.abs(t - lo);
    const dHi = Math.abs(t - hi);
    const which: Thumb = dLo < dHi ? "lo" : dLo > dHi ? "hi" : t < lo ? "lo" : "hi";
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(which);
    thumbs.current[which]?.focus({ preventScroll: true });
    move(which, t);
  };
  const drift = (e: PointerEvent<HTMLDivElement>) => {
    if (drag) move(drag, posAt(e.clientX));
  };
  const up = () => setDrag(null);

  const key = (which: Thumb) => (e: KeyboardEvent<HTMLDivElement>) => {
    const at = which === "lo" ? lo : hi;
    const big = 0.1;
    const small = e.shiftKey ? big : 0.02;
    const to: Record<string, number> = { ArrowLeft: at - small, ArrowDown: at - small, ArrowRight: at + small, ArrowUp: at + small, PageDown: at - big, PageUp: at + big, Home: 0, End: 1 };
    if (!(e.key in to)) return;
    e.preventDefault();
    move(which, to[e.key]!);
  };

  const tip = (which: Thumb) => {
    const at = which === "lo" ? lo : hi;
    if (which === "lo" && at <= 0) return "No min";
    if (which === "hi" && at >= 1) return `${scale.format(scale.max)}+`;
    return scale.format(valueAt(scale, at));
  };

  return (
    <div className={`rng${touched ? " set" : ""}${drag ? " drag" : ""}${className ? ` ${className}` : ""}`} role="group" aria-label={label}>
      {/* one line: name, unit picker (size), value, reset; the track sits underneath */}
      <div className="rng-h">
        <span className="cap">{label}</span>
        {extra}
        <b aria-live="polite" title={touched ? undefined : "Drag the handles to choose"}>
          {touched ? rangeText(scale, lo, hi, any) : any}
        </b>
        {touched && (
          <button type="button" className="rst" onClick={onReset} aria-label={`Reset ${label.toLowerCase()}`} title="Reset">
            <Icon name="x" size={12} strokeWidth={2.8} />
          </button>
        )}
      </div>
      <div ref={track} className="track" style={{ "--lo": lo, "--hi": hi } as CSSProperties} onPointerDown={down} onPointerMove={drift} onPointerUp={up} onPointerCancel={up}>
        <i className="rail" />
        <i className="fill" />
        {(["lo", "hi"] as const).map((w) => (
          <div
            key={w}
            ref={(el) => {
              thumbs.current[w] = el;
            }}
            className={`th${drag === w ? " on" : ""}`}
            style={{ "--p": w === "lo" ? lo : hi } as CSSProperties}
            role="slider"
            tabIndex={0}
            aria-label={`${w === "lo" ? "Lowest" : "Highest"} ${label.toLowerCase()}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((w === "lo" ? lo : hi) * 100)}
            aria-valuetext={tip(w)}
            onKeyDown={key(w)}
          >
            <span className="tip">{tip(w)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
