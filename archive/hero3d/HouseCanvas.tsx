"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Anchor, HouseController, Projected } from "../hero3d/house";

/** Where the three labels sit on the house: the front door, the right end of the upper floor, the stone tower. */
const ANCHORS: Anchor[] = [
  { pos: [2.62, 2.4, 2.5], normal: [0, 0, 1] },
  { pos: [5.7, 5.2, 0.8], normal: [1, 0, 0] },
  { pos: [-5.8, 5.6, -0.4], normal: [-1, 0, 0] },
];

const subscribeTheme = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
};
const siteIsDark = () => document.documentElement.getAttribute("data-theme") === "dark";

type Mode = "site" | "day" | "dusk";

/** WebGL can be skipped: no support, data saver on, or a very small device. Then the street drawing shows instead. */
function canRun3d(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory !== undefined && nav.deviceMemory < 2)) return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/**
 * The hero's 3D house. The scene code (three.js) is fetched only after the page has painted, so it
 * never delays the first screen; until it arrives a soft placeholder holds the space. Follows the
 * site theme (day in light mode, dusk with lit windows in dark mode) unless the visitor flips it.
 */
export function HouseCanvas({ spots, fallback }: { spots: string[]; fallback: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  const ctrl = useRef<HouseController | null>(null);
  const [phase, setPhase] = useState<"load" | "live" | "off">("load");
  const [mode, setMode] = useState<Mode>("site");
  const [spun, setSpun] = useState(false);
  const siteDark = useSyncExternalStore(subscribeTheme, siteIsDark, () => false);
  const dark = mode === "site" ? siteDark : mode === "dusk";

  useEffect(() => {
    let gone = false;
    const run = async () => {
      if (!canRun3d()) return setPhase("off");
      const { mountHouse } = await import("../hero3d/house");
      if (gone || !canvas.current || !host.current) return;
      const accent = getComputedStyle(host.current).getPropertyValue("--b-y").trim();
      ctrl.current = mountHouse(canvas.current, host.current, {
        dark: siteIsDark(),
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        accent,
        anchors: ANCHORS,
        onProject: (pts: Projected[]) =>
          pts.forEach((p, i) => {
            const el = labels.current[i];
            if (!el) return;
            el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
            el.style.opacity = p.vis.toFixed(2);
          }),
        onFirstDrag: () => setSpun(true),
      });
      setPhase("live");
    };
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const id = idle(() => void run().catch(() => !gone && setPhase("off")));
    return () => {
      gone = true;
      cancel(id);
      ctrl.current?.dispose();
      ctrl.current = null;
    };
  }, []);

  useEffect(() => {
    ctrl.current?.setDark(dark);
  }, [dark, phase]);

  if (phase === "off") return <div className="b-h3-off">{fallback}</div>;

  return (
    <div ref={host} className={`b-h3-house ${phase}${dark ? " dusk" : ""}`}>
      <span className="ph" aria-hidden="true" />
      <canvas ref={canvas} role="img" aria-label="A modern house on a lawn, turning slowly. Drag to turn it." />
      <div className="tags" aria-hidden="true">
        {spots.slice(0, ANCHORS.length).map((s, i) => (
          <span
            key={s}
            className="tag3"
            ref={(el) => {
              labels.current[i] = el;
            }}
          >
            <i />
            {s}
          </span>
        ))}
      </div>
      <button type="button" className="b-h3-mode" onClick={() => setMode(dark ? "day" : "dusk")} aria-pressed={dark} aria-label={dark ? "Show the house by day" : "Show the house at dusk"}>
        <Icon name={dark ? "sun" : "moon"} size={16} strokeWidth={2.2} />
        {dark ? "Day" : "Dusk"}
      </button>
      {!spun && phase === "live" && (
        <span className="b-h3-hint" aria-hidden="true">
          <Icon name="refresh" size={14} strokeWidth={2.4} />
          Drag to turn
        </span>
      )}
    </div>
  );
}
