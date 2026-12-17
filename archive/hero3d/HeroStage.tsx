"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { searchHref, type Filters } from "../query";
import type { CardListing } from "../types";
import { CountUp } from "./CountUp";
import { HouseCanvas } from "./HouseCanvas";

const SPOT_MS = 6500;
const LAC = 100_000;
const CRORE = 10_000_000;

const TYPES = [
  { slug: "residential", label: "Homes", icon: "house" },
  { slug: "commercial", label: "Commercial", icon: "bank" },
  { slug: "land", label: "Plots", icon: "plot" },
] as const;

const BUDGETS: { label: string; min?: number; max?: number }[] = [
  { label: "Any budget" },
  { label: "Under 50 Lac", max: 50 * LAC },
  { label: "50 Lac to 1 Crore", min: 50 * LAC, max: CRORE },
  { label: "1 to 2 Crore", min: CRORE, max: 2 * CRORE },
  { label: "2 to 5 Crore", min: 2 * CRORE, max: 5 * CRORE },
  { label: "Above 5 Crore", min: 5 * CRORE },
];

type Props = {
  city: { slug: string; name: string };
  listings: CardListing[];
  areas: { slug: string; name: string }[];
  spots: string[];
  eyebrow: string;
  title: string;
  highlight: string;
  text: string;
  primary: string;
  secondary: string;
  stats: { value: string; label: string }[];
  mapHref: string;
  fallback: ReactNode;
};

/** Words that rise one after another; `from` offsets the stagger so the highlight follows the title. */
function Words({ text, from = 0 }: { text: string; from?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={`${w}${i}`} className="b-w">
          <span style={{ animationDelay: `${0.2 + (from + i) * 0.07}s` }}>{w}</span>{" "}
        </span>
      ))}
    </>
  );
}

/**
 * Buyer home hero: the pitch on the left, a 3D house on a lawn on the right that blends into the
 * page, and a search dock under both. Labels on the house are the "Why LEADS" points, and a card
 * over the lawn cycles through listings that just went live.
 */
export function HeroStage({ city, listings, areas, spots, eyebrow, title, highlight, text, primary, secondary, stats, mapHref, fallback }: Props) {
  const router = useRouter();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [type, setType] = useState<(typeof TYPES)[number]["slug"]>("residential");
  const [area, setArea] = useState("");
  const [budget, setBudget] = useState(0);
  const [beds, setBeds] = useState(0);
  const n = listings.length;

  useEffect(() => {
    if (n < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), SPOT_MS);
    return () => clearTimeout(t);
  }, [i, n, paused]);

  function go(e: FormEvent) {
    e.preventDefault();
    const b = BUDGETS[budget] ?? BUDGETS[0]!;
    const f: Partial<Filters> = { type, area: area ? [area] : [], min: b.min, max: b.max, beds: type === "residential" && beds ? beds : undefined };
    router.push(searchHref(city.slug, f));
  }

  const cur = listings[i];
  return (
    <section className="b-h3" aria-label={`Find property in ${city.name}`}>
      <div className="b-h3-grid">
        <div className="copy">
          <span className="b-eyebrow">
            <i />
            {eyebrow}
          </span>
          <h1>
            <Words text={title} />
            <span className="b-hl">
              <Words text={highlight} from={title.split(" ").length} />
            </span>
          </h1>
          <p className="b-lead">{text}</p>
          <div className="b-row ctas">
            <Link href={searchHref(city.slug)} className="b-btn y lg">
              {primary}
              <Icon name="arrow" size={16} strokeWidth={2.4} />
            </Link>
            <Link href={mapHref} className="b-btn lg o2">
              <Icon name="map" size={17} strokeWidth={2.2} />
              {secondary}
            </Link>
          </div>
          <div className="stats">
            {stats.map((k) => (
              <div key={k.label}>
                <b>
                  <CountUp value={k.value} />
                </b>
                <span>{k.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="vis">
          <HouseCanvas spots={spots} fallback={fallback} />
          {cur && (
            <aside className="spot" aria-label="Just listed" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
              <Link key={cur.id} href={cur.href} className="spot-card">
                {cur.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote listing photos, same as the cards
                  <img src={cur.image} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="noimg">
                    <Icon name="house" size={22} />
                  </span>
                )}
                <span className="txt">
                  <span className="tag">Just listed</span>
                  <b>{cur.priceText}</b>
                  <span className="loc">
                    <Icon name="pin" size={13} strokeWidth={2.2} />
                    {cur.locality}
                  </span>
                </span>
                <Icon name="arrow" size={16} strokeWidth={2.4} />
              </Link>
              {n > 1 && (
                <div className="dots" role="tablist" aria-label="Listings that just went live">
                  {listings.map((s, k) => (
                    <button key={s.id} type="button" role="tab" aria-selected={k === i} aria-label={`Show ${s.title}`} className={k === i ? "on" : ""} onClick={() => setI(k)}>
                      <span className={paused ? "hold" : ""} />
                    </button>
                  ))}
                </div>
              )}
            </aside>
          )}
        </div>
      </div>

      <form className="b-dock" onSubmit={go} aria-label="Search properties">
        <div className="tabs" role="tablist" aria-label="Property group">
          {TYPES.map((t) => (
            <button key={t.slug} type="button" role="tab" aria-selected={type === t.slug} onClick={() => setType(t.slug)}>
              <Icon name={t.icon} size={16} strokeWidth={2.2} />
              {t.label}
            </button>
          ))}
        </div>
        <label>
          <span>Area</span>
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All of {city.name}</option>
            {areas.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Budget</span>
          <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            {BUDGETS.map((b, k) => (
              <option key={b.label} value={k}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <label className={type === "residential" ? "" : "off"}>
          <span>Bedrooms</span>
          <select value={beds} onChange={(e) => setBeds(Number(e.target.value))} disabled={type !== "residential"}>
            <option value={0}>Any</option>
            {[1, 2, 3, 4, 5].map((b) => (
              <option key={b} value={b}>
                {b}+
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="b-btn y lg go">
          <Icon name="search" size={17} strokeWidth={2.4} />
          Search
        </button>
      </form>
    </section>
  );
}
