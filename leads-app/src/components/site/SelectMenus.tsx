"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";

/**
 * Every single-choice <select> on the three sites opens this list instead of the browser's own menu,
 * which is unstyled (black on some systems). The <select> itself stays: it keeps the value, the form
 * field, `required`, the closed look and React's onChange (a choice sets its value and fires `change`).
 * Touch screens keep the native picker, which suits them better. `data-native` on a select opts out.
 *
 * Keyboard, on the focused select: Enter, Space, Alt+Arrow or an arrow opens; arrows, Home and End move;
 * Enter or Space chooses; Escape or Tab closes; typing jumps to the first option starting with it.
 */

type Item = { value: string; label: string; disabled: boolean };
type Menu = { el: HTMLSelectElement; items: Item[]; active: number; top: number; left: number; width: number; maxHeight: number; up: boolean };

const LIST_ID = "select-menu";
const GAP = 6;

const eligible = (t: EventTarget | null): t is HTMLSelectElement =>
  t instanceof HTMLSelectElement && !t.multiple && t.size <= 1 && !t.disabled && !t.hasAttribute("data-native") && window.matchMedia("(pointer: fine)").matches;

function itemsOf(el: HTMLSelectElement): Item[] {
  // a disabled empty option is only a placeholder ("Choose a topic"): the closed select already shows it
  return [...el.options].filter((o) => !(o.disabled && o.value === "")).map((o) => ({ value: o.value, label: o.text, disabled: o.disabled }));
}

function place(el: HTMLSelectElement, count: number): Pick<Menu, "top" | "left" | "width" | "maxHeight" | "up"> {
  const r = el.getBoundingClientRect();
  const want = Math.min(count * 40 + 12, 320);
  const below = window.innerHeight - r.bottom - GAP - 8;
  const above = r.top - GAP - 8;
  const up = below < Math.min(want, 200) && above > below;
  const width = Math.max(r.width, 160);
  const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
  return { up, left, width, top: up ? r.top - GAP : r.bottom + GAP, maxHeight: Math.max(120, Math.min(want, up ? above : below)) };
}

const step = (items: Item[], from: number, by: 1 | -1): number => {
  for (let i = from + by; i >= 0 && i < items.length; i += by) if (!items[i]!.disabled) return i;
  return from;
};

export function SelectMenus() {
  const [menu, setMenuState] = useState<Menu | null>(null);
  // the document listeners read the open menu between renders
  const ref = useRef<Menu | null>(null);
  const setMenu = useCallback((m: Menu | null) => {
    ref.current = m;
    setMenuState(m);
  }, []);
  const typed = useRef({ text: "", at: 0 });

  const close = useCallback(() => {
    const m = ref.current;
    if (!m) return;
    m.el.removeAttribute("aria-expanded");
    m.el.removeAttribute("aria-controls");
    m.el.removeAttribute("aria-activedescendant");
    setMenu(null);
  }, [setMenu]);

  const open = useCallback((el: HTMLSelectElement) => {
    const items = itemsOf(el);
    if (!items.length) return;
    const current = items.findIndex((i) => i.value === el.value);
    el.setAttribute("aria-expanded", "true");
    el.setAttribute("aria-controls", LIST_ID);
    setMenu({ el, items, active: current >= 0 ? current : step(items, -1, 1), ...place(el, items.length) });
  }, [setMenu]);

  const choose = useCallback(
    (i: number) => {
      const m = ref.current;
      const item = m?.items[i];
      if (!m || !item || item.disabled) return;
      if (m.el.value !== item.value) {
        // React keeps its own copy of a controlled value: set the DOM value the way the browser would, then say so
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(m.el, item.value);
        m.el.dispatchEvent(new Event("input", { bubbles: true }));
        m.el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      close();
      m.el.focus();
    },
    [close],
  );

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.(`#${LIST_ID}`)) return;
      if (e.button === 0 && eligible(t)) {
        e.preventDefault();
        t.focus();
        if (ref.current?.el === t) close();
        else open(t);
        return;
      }
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      const m = ref.current;
      if (!eligible(e.target)) return;
      if (!m || m.el !== e.target) {
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "F4") {
          e.preventDefault();
          open(e.target);
        }
        return;
      }
      const move = (active: number) => setMenu({ ...m, active });
      switch (e.key) {
        case "ArrowDown":
          return e.preventDefault(), move(step(m.items, m.active, 1));
        case "ArrowUp":
          return e.preventDefault(), e.altKey ? choose(m.active) : move(step(m.items, m.active, -1));
        case "Home":
          return e.preventDefault(), move(step(m.items, -1, 1));
        case "End":
          return e.preventDefault(), move(step(m.items, m.items.length, -1));
        case "Enter":
        case " ":
          return e.preventDefault(), choose(m.active);
        case "Escape":
          // a dialog around the select stays open
          return e.preventDefault(), e.stopPropagation(), close();
        case "Tab":
          return close();
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const now = Date.now();
        typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
        const hit = m.items.findIndex((i) => !i.disabled && i.label.toLowerCase().startsWith(typed.current.text));
        if (hit >= 0) move(hit);
      }
    };
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest(`#${LIST_ID}`))) close();
    };
    const onBlur = (e: FocusEvent) => {
      if (ref.current && e.target === ref.current.el) close();
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("focusout", onBlur, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("focusout", onBlur, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close, choose, setMenu]);

  // keep the active option in view and tell screen readers which one it is. Only the list scrolls
  // (scrollIntoView would also scroll the page, which closes the menu), and only when the keyboard
  // moved: scrolling under a hovering mouse hovers the next option and the list jitters.
  const list = useRef<HTMLUListElement>(null);
  const byMouse = useRef(false);
  useEffect(() => {
    if (!menu) return;
    menu.el.setAttribute("aria-activedescendant", `${LIST_ID}-${menu.active}`);
    if (byMouse.current) {
      byMouse.current = false;
      return;
    }
    const box = list.current;
    const li = box?.querySelector<HTMLElement>(`[data-i="${menu.active}"]`);
    if (!box || !li) return;
    if (li.offsetTop < box.scrollTop) box.scrollTop = li.offsetTop - 6;
    else if (li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop + li.offsetHeight - box.clientHeight + 6;
  }, [menu]);

  if (!menu) return null;
  const selected = menu.el.value;
  return createPortal(
    <ul
      ref={list}
      id={LIST_ID}
      role="listbox"
      aria-label={menu.el.getAttribute("aria-label") ?? menu.el.labels?.[0]?.textContent ?? undefined}
      className={`dd ${menu.up ? "up" : ""}`}
      style={{ left: menu.left, minWidth: menu.width, maxHeight: menu.maxHeight, ...(menu.up ? { bottom: window.innerHeight - menu.top } : { top: menu.top }) }}
    >
      {menu.items.map((item, i) => (
        <li
          key={`${item.value}-${i}`}
          id={`${LIST_ID}-${i}`}
          data-i={i}
          role="option"
          aria-selected={item.value === selected}
          aria-disabled={item.disabled || undefined}
          data-active={i === menu.active || undefined}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => {
            if (item.disabled || i === menu.active) return;
            byMouse.current = true;
            setMenu({ ...menu, active: i });
          }}
          onClick={() => choose(i)}
        >
          <span className="dd-l">{item.label}</span>
          {item.value === selected && <Icon name="check" size={16} strokeWidth={2.4} className="dd-ck" />}
        </li>
      ))}
    </ul>,
    document.body,
  );
}
