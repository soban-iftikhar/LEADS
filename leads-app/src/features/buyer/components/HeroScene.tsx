import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { buildScene, pinAt, type House } from "../scene";
import type { CardListing } from "../types";

const SCENE = buildScene();
const CARS = [
  { cls: "cA", delay: "0s", g: SCENE.carI, top: "#FFFFFF", side: "#E4E4DE", front: "#CFCFC6" },
  { cls: "cB", delay: "-6s", g: SCENE.carI, top: "#3B3933", side: "#27251F", front: "#1E1C17" },
  { cls: "cC", delay: "-3s", g: SCENE.carJ, top: "var(--car-c-top)", side: "var(--car-c-side)", front: "var(--car-c-front)" },
  { cls: "cD", delay: "-8s", g: SCENE.carJ, top: "#CFCFC6", side: "#B8B8AE", front: "#88887E" },
];

/**
 * Isometric street (DESIGN_GUIDE 4.3). Yellow houses carry real live listings; their price pins open
 * the listing. Inline SVG and CSS only: no JavaScript, and animation stops for reduced motion.
 */
export function HeroScene({ pins, cityName }: { pins: CardListing[]; cityName: string }) {
  const houses = SCENE.items.filter((i): i is House => i.kind === "house");
  const saleIdx = new Map(SCENE.sale.slice(0, pins.length).map((id, i) => [id, i]));
  return (
    <div className="b-scenebox">
      <svg className="b-scene" viewBox="200 70 800 520" role="img" aria-label={`A street in ${cityName}. Yellow houses are for sale on LEADS.`}>
        <g className="sun" aria-hidden="true">
          <g className="rays" style={{ stroke: "var(--b-y)", strokeWidth: 4, strokeLinecap: "round" }}>
            <path d="M880 104v-9M880 176v9M844 140h-9M916 140h9M855 115l-6-6M905 165l6 6M855 165l-6 6M905 115l6-6" />
          </g>
          <circle cx="880" cy="140" r="26" style={{ fill: "var(--b-y)", stroke: "var(--b-mark)", strokeWidth: 2.5 }} />
          <path d="M870 144q10 8 20 0" style={{ fill: "none", stroke: "var(--b-mark)", strokeWidth: 2.5, strokeLinecap: "round" }} />
          <circle cx="871" cy="135" r="2.4" fill="var(--b-mark)" />
          <circle cx="889" cy="135" r="2.4" fill="var(--b-mark)" />
        </g>
        <path d="M40 330 C160 190 260 160 380 205 C470 150 580 120 690 170 C790 130 930 140 1160 300 L1160 380 L40 380Z" style={{ fill: "var(--sc-hill1)" }} />
        <path d="M110 350 C230 250 330 245 440 262 C540 220 660 210 760 240 C880 205 1000 235 1110 330 L1110 380 L110 380Z" style={{ fill: "var(--sc-hill2)" }} />
        <g style={{ fill: "var(--sc-hill3)" }} aria-hidden="true">
          <path d="M282 212 308 188 334 212z" />
          <rect x="268" y="174" width="3" height="40" />
          <rect x="345" y="174" width="3" height="40" />
          <rect x="288" y="182" width="2.4" height="32" />
          <rect x="326" y="182" width="2.4" height="32" />
        </g>
        <g transform="translate(300 128)" aria-hidden="true">
          <g className="kite">
            <path d="M0 26 L120 210" style={{ stroke: "#8A8A84", strokeWidth: 0.8, opacity: 0.6 }} />
            <path d="M0 -22 L15 0 L0 24 L-15 0Z" style={{ fill: "var(--b-y)", stroke: "var(--b-mark)", strokeWidth: 1.5, strokeLinejoin: "round" }} />
            <path className="tail" d="M0 24 q-8 9 0 18 q8 9 0 18 q-8 9 0 18" style={{ fill: "none", stroke: "#8A8A84", strokeWidth: 1.6, strokeLinecap: "round" }} />
          </g>
        </g>
        <polygon points={SCENE.slabL} style={{ fill: "var(--sc-slabl)" }} />
        <polygon points={SCENE.slabR} style={{ fill: "var(--sc-slabr)" }} />
        <polygon points={SCENE.ground} style={{ fill: "var(--sc-ground)" }} />
        {SCENE.roads.map((r) => (
          <polygon key={r} points={r} style={{ fill: "var(--sc-road)" }} />
        ))}
        {SCENE.parks.map((p) => (
          <polygon key={p} points={p} style={{ fill: "var(--sc-hill2)" }} />
        ))}
        <path d={SCENE.dash} style={{ fill: "none", stroke: "#CFCFC6", strokeWidth: 2, strokeDasharray: "10 10" }} />
        {CARS.map((c) => (
          <g key={c.cls} className={`car ${c.cls}`} style={{ animationDelay: c.delay }} aria-hidden="true">
            <g className="bounce">
              <ellipse cx="0" cy="2" rx="20" ry="9" fill="#000" opacity=".1" />
              <polygon points={c.g.side} fill={c.side} />
              <polygon points={c.g.front} fill={c.front} />
              <polygon points={c.g.top} fill={c.top} />
              <polygon points={c.g.cside} style={{ fill: "var(--sc-car)" }} />
              <polygon points={c.g.cfront} style={{ fill: "var(--sc-car)" }} opacity=".8" />
              <polygon points={c.g.ctop} fill={c.top} />
              <ellipse cx="0" cy="0" rx="3.6" ry="3.6" transform={c.g.w1} fill="var(--b-mark)" />
              <ellipse cx="0" cy="0" rx="3.6" ry="3.6" transform={c.g.w2} fill="var(--b-mark)" />
            </g>
          </g>
        ))}
        {SCENE.items.map((it) =>
          it.kind === "tree" ? (
            <g key={`t${it.x}-${it.cy}`} aria-hidden="true">
              <path d={it.trunk} style={{ stroke: "#66665F", strokeWidth: 3.5, strokeLinecap: "round" }} />
              <circle cx={it.x} cy={it.cy} r={it.r} style={{ fill: "var(--sc-tree1)" }} />
              <circle cx={it.x2} cy={it.cy2} r={it.r2} style={{ fill: "var(--sc-tree2)" }} />
            </g>
          ) : (
            <g key={it.id} className={`house${saleIdx.has(it.id) ? ` sale s${saleIdx.get(it.id)}` : ""}`} aria-hidden="true">
              <polygon className="lf" points={it.left} />
              <polygon className="rt" points={it.right} />
              <polygon className="roof" points={it.top} />
              <polygon className="par" points={it.par} />
              <polygon className="win" points={it.w1} />
              <polygon className="win" points={it.w2} />
              <polygon className="win" points={it.w3} />
              <polygon className="door" points={it.door} />
              <polygon className="tk" points={it.tkL} />
              <polygon className="tk" points={it.tkR} opacity=".75" />
            </g>
          ),
        )}
      </svg>
      {pins.map((p, i) => {
        const h = houses.find((x) => x.id === SCENE.sale[i]);
        if (!h) return null;
        const at = pinAt(h);
        return (
          <Link key={p.id} href={p.href} className="b-hpin" style={{ left: `${at.x}%`, top: `${at.y}%`, animationDelay: `${i * 0.5}s` }} aria-label={`${p.title}, ${p.priceText}`}>
            {p.priceShort}
            <small>{p.locality}</small>
          </Link>
        );
      })}
      <div className="b-badge">
        <span className="t">
          <Icon name="check" size={17} strokeWidth={2.8} />
        </span>
        <span>
          <b>Yellow homes are on sale</b>
          <span>Tap a price to open it</span>
        </span>
      </div>
    </div>
  );
}
