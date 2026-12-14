"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Column } from "@/lib/admin/resource";

const KEY = "leads-columns:";
const EVENT = "leads-columns";

const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};

/**
 * Which columns a person sees on a list, remembered in this browser. Fixed columns always show;
 * the rest start as the list sets them until someone changes them in Columns.
 */
export function useColumns(resource: string, columns: Column[]) {
  const key = KEY + resource;
  const read = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // storage blocked: the list's own choice
    }
  };
  const saved = useSyncExternalStore(subscribe, read, () => null);
  const visible = useMemo(() => {
    const picked = saved === null ? null : new Set(saved.split(","));
    return columns.filter((c) => c.fixed || (picked ? picked.has(c.key) : !c.off));
  }, [columns, saved]);

  const write = useCallback(
    (keys: string[] | null) => {
      try {
        if (keys) localStorage.setItem(key, keys.join(","));
        else localStorage.removeItem(key);
      } catch {
        // storage blocked: nothing to remember
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  const toggle = (k: string) => write(visible.some((c) => c.key === k) ? visible.filter((c) => c.key !== k).map((c) => c.key) : [...visible.map((c) => c.key), k]);

  return { visible, toggle, reset: () => write(null), changed: saved !== null };
}
