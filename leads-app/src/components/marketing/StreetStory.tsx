"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Neighbourhood } from "./Neighbourhood";
import { captionAt, progressOf, SCENE, sceneStep } from "./scene";

/** The same rule as `.story` in landing.css: without it the section is not pinned and shows every step. */
const PINNED = "(min-height: 560px) and (prefers-reduced-motion: no-preference)";
/** Not pinned: the street rests on the moment the leads arrive. */
const REST = 5;

const REPLIES = [
  { ini: "SI", name: "Soban Iftikhar", said: "Ji, interested!" },
  { ini: "MT", name: "Mamoon Tahir", said: "Kab dekh sakte hain?" },
];
const STATUS = ["Tap a house to make it yours", "Listed on LEADS", "Finding buyers nearby", "Messaging 6 people", "2 people said yes", "2 new leads for you", "Sold"];

type Props = { kicker: string; title: string; highlight: string; text: string; steps: { who: string; title: string; text: string }[] };

/**
 * "How it works", told by one street. The section stays on screen while the reader scrolls through it:
 * the camera flies into the house, buyers are found and messaged, two reply, and it sells. Tapping a
 * step scrolls to it; tapping another house tells the story from there.
 */
export function StreetStory({ kicker, title, highlight, text, steps }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [homeId, setHomeId] = useState(SCENE.defaultHome);
  const [resetting, setResetting] = useState(false);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    const el = track.current;
    const box = pin.current;
    if (!el || !box) return;
    const mq = window.matchMedia(PINNED);
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (!mq.matches) return setStep(REST);
      const top = Number.parseFloat(getComputedStyle(box).top) || 0;
      setStep(sceneStep((top - el.getBoundingClientRect().top) / Math.max(1, el.offsetHeight - box.offsetHeight)));
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const io = new IntersectionObserver(([en]) => setSeen(en.isIntersecting));
    io.observe(el);
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    mq.addEventListener("change", queue);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      mq.removeEventListener("change", queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const goTo = useCallback((i: number) => {
    const el = track.current;
    const box = pin.current;
    if (!el || !box || !window.matchMedia(PINNED).matches) return;
    const top = Number.parseFloat(getComputedStyle(box).top) || 0;
    const start = window.scrollY + el.getBoundingClientRect().top - top;
    window.scrollTo({ top: start + progressOf(i) * (el.offsetHeight - box.offsetHeight), behavior: "smooth" });
  }, []);

  const pick = (id: string) => {
    setResetting(true);
    setHomeId(id);
    setTimeout(() => setResetting(false), 60);
    if (step === 0) goTo(0);
  };

  const on = captionAt(step, steps.length);
  return (
    <div ref={track} id="how" className="story" data-zoom data-topic="how">
      <section ref={pin} className="st-pin" aria-labelledby="how-h">
        <div className="st-frame">
          <div className="st-copy">
            <p className="kicker">{kicker}</p>
            <h2 id="how-h">
              {title}
              {highlight && <> <span className="mk go">{highlight}</span></>}
            </h2>
            <p className="st-lead">{text}</p>
            <ol className="st-steps">
              {steps.map((s, i) => (
                <li key={i} className={i === on ? "on" : i < on ? "past" : ""} aria-current={i === on ? "step" : undefined}>
                  <button type="button" onClick={() => goTo(i)}>
                    <span className="n" aria-hidden="true">{i + 1}</span>
                    <span className="t">{s.title}</span>
                    <span className="who">{s.who}</span>
                  </button>
                  <div className="more">
                    <p>{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="st-scene">
            <Neighbourhood homeId={homeId} step={resetting ? 0 : step} resetting={resetting} paused={!seen} onPick={pick} />
            <p className="st-now" aria-hidden="true">{STATUS[step]}</p>
            <div className={`st-replies ${step >= 4 ? "on" : ""}`} aria-hidden="true">
              {REPLIES.map((r) => (
                <div key={r.ini} className="st-reply">
                  <span className="av">{r.ini}</span>
                  <span>
                    <b>{r.name}</b>
                    {r.said}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
