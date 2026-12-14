"use client";

import { useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

export type PropertyTab = { key: string; label: string; panel: ReactNode; /** full width, no sidebar */ wide?: boolean; /** only rendered while open (the map) */ lazy?: boolean };

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const getHash = () => window.location.hash.slice(1);
const getServerHash = () => "";

/**
 * Property tabs (DESIGN_GUIDE 7.1): hash links (#photos, #overview…) so a tab can be shared, content
 * swaps without a page load, arrow keys move between tabs. The sidebar hides on a wide tab (Location).
 */
export function PropertyTabs({ tabs, aside }: { tabs: PropertyTab[]; aside: ReactNode }) {
  const hash = useSyncExternalStore(subscribe, getHash, getServerHash);
  const active = tabs.some((t) => t.key === hash) ? hash : (tabs[0]?.key ?? "");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wide = tabs.some((t) => t.key === active && t.wide);

  const select = (key: string, focus = false) => {
    history.replaceState(null, "", `#${key}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    if (focus) refs.current[key]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.findIndex((t) => t.key === active);
    const go = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
    if (go === undefined) return;
    e.preventDefault();
    const next = tabs[(go + tabs.length) % tabs.length];
    if (next) select(next.key, true);
  };

  return (
    <div className={`b-pgrid${wide ? " wide" : ""}`}>
      <div style={{ minWidth: 0 }}>
        <div role="tablist" aria-label="Property sections" className="b-ptabs">
          {tabs.map((t) => {
            const on = t.key === active;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  refs.current[t.key] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={on}
                aria-controls={`panel-${t.key}`}
                tabIndex={on ? 0 : -1}
                onClick={() => select(t.key)}
                onKeyDown={onKeyDown}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        {tabs.map((t) => (
          <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={t.key !== active} tabIndex={0} className={`b-panel${t.key === active ? " b-pane" : ""}`}>
            {t.lazy && t.key !== active ? null : t.panel}
          </div>
        ))}
      </div>
      {!wide && <aside>{aside}</aside>}
    </div>
  );
}
