"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Fades a section in when it scrolls into view. The hidden state is only set by script and only for
 * content still below the screen, so nothing is ever hidden without JavaScript.
 * `perch` marks the section as a spot where Ghar leans in (GharPerch); the value picks his lines.
 */
export function Reveal({ children, className, perch }: { children: ReactNode; className?: string; perch?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || el.getBoundingClientRect().top < window.innerHeight) return;
    el.classList.add("b-rv");
    let done: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        el.classList.add("in");
        done = setTimeout(() => el.classList.remove("b-rv", "in"), 1400); // hover effects take over again
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      clearTimeout(done);
      el.classList.remove("b-rv", "in");
    };
  }, []);
  return (
    <div ref={box} className={className} data-perch={perch}>
      {children}
    </div>
  );
}
