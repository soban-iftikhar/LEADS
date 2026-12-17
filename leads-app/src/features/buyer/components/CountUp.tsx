"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Counts the first number in `value` up once, when it first scrolls into view ("1,240+" stays "1,240+").
 * Static for reduced motion. Re-renders of the parent (the hero's photo timer) never restart it.
 */
export function CountUp({ value }: { value: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  const digits = /\d[\d,]*/.exec(value)?.[0] ?? "";
  const target = digits ? Number(digits.replace(/,/g, "")) : 0;
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    const node = el.current;
    if (!node || done.current || target < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      done.current = true;
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1400);
        setShown(Math.round(target * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(node);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [target]);

  if (!digits || shown === null) return <span ref={el}>{value}</span>;
  return <span ref={el}>{value.replace(digits, shown.toLocaleString("en-US"))}</span>;
}
