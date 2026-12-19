"use client";

import { useEffect, useRef } from "react";

/**
 * Everything that moves with the scroll on the landing page, from one listener:
 *
 * - `data-rv="<key>"` triggers, and every `data-rv-group="<key>"` fades in with it, once.
 * - `data-zoom` gets `--p`, from 0 as it enters the screen to 1 near the top. landing.css turns it
 *   into the zooms. Without JS or with reduced motion `--p` is never set and everything is full size.
 * - `data-topic` tells Ghar which section is being read, so his questions fit it.
 */
export function ScrollMotion({ rootId }: { rootId: string }) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;

    const topics = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) window.dispatchEvent(new CustomEvent("ghar-topic", { detail: (en.target as HTMLElement).dataset.topic }));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    root.querySelectorAll("[data-topic]").forEach((el) => topics.observe(el));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => topics.disconnect();

    root.classList.add("armed");
    const reveals = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          reveals.unobserve(en.target);
          root.querySelectorAll(`[data-rv-group="${en.target.getAttribute("data-rv")}"]`).forEach((el) => el.classList.add("in"));
        }
      },
      { threshold: 0.15 },
    );
    root.querySelectorAll("[data-rv]").forEach((el) => reveals.observe(el));

    const zooms = [...root.querySelectorAll<HTMLElement>("[data-zoom]")];
    let raf = 0;
    const measure = () => {
      raf = 0;
      const vh = window.innerHeight;
      // read everything first, then write, so the browser lays out once
      const at = zooms.map((el) => Math.min(1, Math.max(0, (vh - el.getBoundingClientRect().top) / (vh * 0.75))));
      const read = window.scrollY / Math.max(1, document.documentElement.scrollHeight - vh);
      zooms.forEach((el, i) => {
        const p = at[i].toFixed(3);
        if (el.style.getPropertyValue("--p") !== p) el.style.setProperty("--p", p);
      });
      if (bar.current) bar.current.style.transform = `scaleX(${read.toFixed(4)})`;
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      topics.disconnect();
      reveals.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [rootId]);

  return <div ref={bar} className="lp-read" aria-hidden="true" />;
}
