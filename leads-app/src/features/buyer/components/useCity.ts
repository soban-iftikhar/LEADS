"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import type { City } from "../types";

const KEY = "leads-city";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

/**
 * The city the buyer is browsing: from the URL (/<city>, /?city=), else the last one they
 * chose, else the first active city. Remembered so menus keep pointing at it on other pages.
 */
export function useCity(cities: City[]): City | null {
  const path = usePathname();
  const params = useSearchParams();
  const stored = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(KEY),
    () => null,
  );
  const fromUrl = path === "/" ? params.get("city") : (cities.find((c) => path === `/${c.slug}` || path.startsWith(`/${c.slug}/`))?.slug ?? null);
  const slug = fromUrl ?? stored;
  const city = cities.find((c) => c.slug === slug) ?? cities[0] ?? null;

  useEffect(() => {
    if (fromUrl && cities.some((c) => c.slug === fromUrl) && window.localStorage.getItem(KEY) !== fromUrl) window.localStorage.setItem(KEY, fromUrl);
  }, [fromUrl, cities]);

  return city;
}
