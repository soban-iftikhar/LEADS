"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { typesInGroup } from "@/lib/property-types";
import { searchHref, UNITS, type Filters } from "../query";
import { PRICE, rangeLimits, SIZE, START, type Unit } from "../range";
import type { CardListing } from "../types";
import { heroPhotosFor, heroSrcSet, type HeroPhoto } from "../hero-photos";
import { CountUp } from "./CountUp";
import { RangeSlider } from "./RangeSlider";

const SPOT_MS = 6500;
const PHOTO_MS = 7000;

const TYPES = [
  { slug: "residential", label: "Residential", icon: "house" },
  { slug: "commercial", label: "Commercial", icon: "bank" },
  { slug: "land", label: "Plots", icon: "plot" },
] as const;

type GroupSlug = (typeof TYPES)[number]["slug"];
/** Homes and plots are measured in marla, shops and offices in square feet. */
const unitFor = (t: GroupSlug): Unit => (t === "commercial" ? "sqft" : "marla");
const UNIT_KEYS = Object.keys(UNITS) as Unit[];

type Props = {
  city: { slug: string; name: string };
  listings: CardListing[];
  areas: { slug: string; name: string }[];
  eyebrow: string;
  title: string;
  highlight: string;
  text: string;
  primary: string;
  secondary: string;
  stats: { value: string; label: string }[];
  mapHref: string;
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
 * The hero's full-width background: landmarks of the city on show (heroPhotosFor), each fading in
 * over the last with a slow zoom, under a flat dark tint so the white copy stays readable.
 */
function Backdrop({ photos, at, was }: { photos: HeroPhoto[]; at: number; was: number }) {
  return (
    <div className="b-h3-bg" aria-hidden="true">
      {photos.map((p, k) => (
        // eslint-disable-next-line @next/next/no-img-element -- static art direction photos, two widths via srcSet
        <img
          key={p.file}
          src={`/hero/${p.file}-1280.webp`}
          srcSet={heroSrcSet(p.file)}
          sizes="100vw"
          alt=""
          className={k === at % photos.length ? "on" : k === was ? "was" : ""}
          style={{ objectPosition: p.focus, transformOrigin: p.focus }}
          loading={k === 0 ? "eager" : "lazy"}
          fetchPriority={k === 0 ? "high" : "auto"}
          decoding="async"
        />
      ))}
    </div>
  );
}

/**
 * Buyer home hero: full-width background photos (Backdrop), the pitch on the left in white, a card of
 * listings that just went live on the right, and a search dock overlapping the bottom edge.
 */
export function HeroStage({ city, listings, areas, eyebrow, title, highlight, text, primary, secondary, stats, mapHref }: Props) {
  const router = useRouter();
  const [i, setI] = useState(0);
  // the city's own landmarks; the page keys this component by city, so switching city restarts the show
  const photos = heroPhotosFor(city.slug);
  const [photo, setPhoto] = useState({ at: 0, was: -1 });
  const [paused, setPaused] = useState(false);
  const [type, setType] = useState<GroupSlug>("residential");
  const [sub, setSub] = useState("");
  const [area, setArea] = useState("");
  // both sliders start mid-range but filter nothing until the visitor moves them
  const [price, setPrice] = useState({ ...START, touched: false });
  const [size, setSize] = useState({ unit: "marla" as Unit, ...START, touched: false });
  // cycle through listings that have a photo; without any, the card still cycles through all of them
  const deck = listings.some((l) => l.image) ? listings.filter((l) => l.image) : listings;
  const n = deck.length;

  useEffect(() => {
    if (n < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setI((i + 1) % n), SPOT_MS);
    return () => clearTimeout(t);
  }, [i, n, paused]);

  useEffect(() => {
    if (photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setPhoto(({ at }) => ({ at: (at + 1) % photos.length, was: at % photos.length })), PHOTO_MS);
    return () => clearTimeout(t);
  }, [photo, photos.length]);

  function go(e: FormEvent) {
    e.preventDefault();
    const cost = price.touched ? rangeLimits(PRICE, price.lo, price.hi) : {};
    const area_ = size.touched ? rangeLimits(SIZE[size.unit], size.lo, size.hi) : {};
    const f: Partial<Filters> = {
      type,
      sub: sub || undefined,
      area: area ? [area] : [],
      min: cost.min,
      max: cost.max,
      size_min: area_.min,
      size_max: area_.max,
      unit: area_.min || area_.max ? size.unit : undefined,
    };
    router.push(searchHref(city.slug, f));
  }

  const cur = deck[i];
  return (
    <section className="b-h3 b-h3-full" aria-label={`Find property in ${city.name}`}>
      <Backdrop photos={photos} at={photo.at} was={photo.was} />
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
                  {deck.map((s, k) => (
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
            <button key={t.slug} type="button" role="tab" aria-selected={type === t.slug} onClick={() => {
                setType(t.slug);
                setSub("");
                setSize({ unit: unitFor(t.slug), ...START, touched: false });
              }}>
              <Icon name={t.icon} size={16} strokeWidth={2.2} />
              {t.label}
            </button>
          ))}
        </div>
        <label className="f-type">
          <span>Property type</span>
          <select value={sub} onChange={(e) => setSub(e.target.value)}>
            <option value="">All {(TYPES.find((t) => t.slug === type)?.label ?? "").toLowerCase()}</option>
            {typesInGroup(type).map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="f-area">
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
        <RangeSlider
          className="f-price"
          label="Budget"
          any="Any budget"
          scale={PRICE}
          lo={price.lo}
          hi={price.hi}
          touched={price.touched}
          onChange={(lo, hi) => setPrice({ lo, hi, touched: true })}
          onReset={() => setPrice({ ...START, touched: false })}
        />
        <RangeSlider
          className="f-size"
          label="Size"
          any="Any size"
          scale={SIZE[size.unit]}
          lo={size.lo}
          hi={size.hi}
          touched={size.touched}
          onChange={(lo, hi) => setSize((z) => ({ ...z, lo, hi, touched: true }))}
          onReset={() => setSize((z) => ({ ...z, ...START, touched: false }))}
          extra={
            <span className="unit">
              <select value={size.unit} aria-label="Size unit" onChange={(e) => setSize({ unit: e.target.value as Unit, ...START, touched: false })}>
                {UNIT_KEYS.map((u) => (
                  <option key={u} value={u}>
                    {UNITS[u]}
                  </option>
                ))}
              </select>
            </span>
          }
        />
        <button type="submit" className="b-btn y lg go" aria-label="Search">
          <Icon name="search" size={19} strokeWidth={2.5} />
          <span className="t">Search</span>
        </button>
      </form>
    </section>
  );
}
