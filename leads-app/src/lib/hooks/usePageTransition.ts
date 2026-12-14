"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";

type Options = {
  /** How long the old page fades out before the route swaps. */
  leaveMs?: number;
};

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * The page transition shared by the customer app and the admin: the old page fades out, then the
 * route swaps.
 * Every same-site link inside the shell gets it, not only the menu.
 */
export function usePageTransition({ leaveMs = 190 }: Options = {}) {
  const path = usePathname();
  const router = useRouter();
  // the path we are leaving; the page is faded out only while we are still on it
  const [leaving, setLeaving] = useState<string | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = useCallback(
    (href: string) => {
      const target = new URL(href, window.location.href);
      if (target.pathname === window.location.pathname) {
        router.push(target.pathname + target.search + target.hash);
        return;
      }
      if (busy.current) return;
      if (reducedMotion()) {
        router.push(href);
        return;
      }
      busy.current = true;
      setLeaving(window.location.pathname);
      timer.current = setTimeout(() => router.push(href), leaveMs);
    },
    [router, leaveMs],
  );

  // the new route has rendered: show it and scroll up
  useEffect(() => {
    busy.current = false;
    if (timer.current) clearTimeout(timer.current);
    window.scrollTo({ top: 0 });
  }, [path]);

  const onClickCapture = (e: MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target || a.hasAttribute("download")) return;
    const href = a.getAttribute("href") ?? "";
    if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/api/")) return;
    const url = new URL(href, window.location.href);
    if (url.pathname === window.location.pathname) return; // filters and anchors: let Link handle it
    e.preventDefault();
    go(href);
  };

  return { path, out: leaving === path, go, onClickCapture };
}
