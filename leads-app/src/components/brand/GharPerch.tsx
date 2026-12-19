"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { GharArea } from "./ghar-faq";
import { GharSvg } from "./GharSvg";

/**
 * Ghar follows the reader down every page of the three sites: he leans on the top edge of each section,
 * left, right, left, in the space above its heading, and pops up as the reader reaches it. Pages can mark
 * their sections (`data-perch="<kind>"`, as the buyer home does through `<Reveal perch>`); anywhere else he
 * finds the main headings himself (markAuto). One Ghar at a time: while he is perched the corner button
 * steps aside ("ghar-perch"), clicking him opens the same chat ("ghar-open"). Rendered by `Ghar`, so he is
 * wherever the chat is. Wide screens only, never with reduced motion, and the × sends him back to the
 * corner for good on this device.
 */

const LINES: Record<string, string[]> = {
  residential: ["Looking for a 5 marla? Ask me 👀", "Psst… I know a good one 🤫", "Want a house near a park? Just ask!"],
  commercial: ["Shop, office or plaza? I know the busy streets 🏪", "Psst… some of these are rent-ready"],
  land: ["Plots! Want the size in kanal? Ask me 📐", "Dreaming of building your own? 🏗️"],
  reasons: ["Questions before you buy? I'm right here 🙋", "Ask me anything, I don't bite 👻"],
  blog: ["Homework before house-hunting? Smart 🤓", "Stuck on transfer or tax? Ask me"],
  // the seller landing page
  "sell-problem": ["Tired of \"is it still available?\" Ask me how we do it 👋", "Keep your portal ad too. Ask me why 💬"],
  "sell-pricing": ["Listing is free. You only pay for leads 👍", "Not sure which package? Tell me what you're selling"],
  "sell-questions": ["Yours isn't here? Ask me 🙋", "Still deciding? I'm happy to explain"],
  contact: ["Or skip the form and just ask me 👋", "I reply faster than email 😉"],
};
/** Lines for sections he found himself, by site. */
const AREA_LINES: Record<GharArea, string[]> = {
  buyer: ["Looking for something specific? Ask me 👀", "Psst… I can compare two areas for you", "Not sure about a price? Ask me 💬"],
  marketing: ["Selling? Listing is free, ask me how 👋", "Want buyers, not just views? I can explain 💼", "Questions about lead packages? I'm right here"],
  app: ["Need a hand with this page? Ask me 🙋", "Psst… I can explain any of this", "Stuck? Just click me 👋"],
  auth: ["Trouble signing in? Ask me 🔑", "I'm here if you need help 👋"],
  admin: ["Need a number? Ask me 📊", "I can find any listing or lead for you 🔎"],
};
// waving comes up twice as often as the rest: it is what catches the eye
const FIDGETS = ["f-wave", "f-wave", "f-look", "f-tilt", "f-tap", "f-hat", "f-blink", "f-puff"];
const OFF_KEY = "leads.gharPerch";
const MQ = "(min-width: 900px) and (prefers-reduced-motion: no-preference)";
const PREF_EVENT = "ghar-perch-pref";

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

function dismissed() {
  try {
    return localStorage.getItem(OFF_KEY) === "off";
  } catch {
    return false;
  }
}

/** Whether he may perch at all: wide screen, motion allowed, not sent back to the corner. */
function subscribe(cb: () => void) {
  const mq = window.matchMedia(MQ);
  mq.addEventListener("change", cb);
  window.addEventListener(PREF_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    mq.removeEventListener("change", cb);
    window.removeEventListener(PREF_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const allowedNow = () => window.matchMedia(MQ).matches && !dismissed();

const hosts = () => Array.from(document.querySelectorAll<HTMLElement>("[data-perch]")).slice(0, 14);

const SKIP = 'dialog, [role="dialog"], [role="alertdialog"], table, nav, header, footer, aside, details, form, [hidden], [aria-hidden="true"], .gp-root';
const MIN_ROOM = 28;
/** Where a page's own content is: its <main>, or the whole body on pages without one. */
const pageRoot = (): HTMLElement => document.querySelector("main") ?? document.body;

/** He would be cut off: the host or something around it clips what sticks out of it. */
function clipped(from: HTMLElement, root: Element): boolean {
  // the page root itself is left out: <main> and <body> often hide sideways overflow, which never cuts him off
  for (let el: HTMLElement | null = from; el && el !== root; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (cs.overflowX !== "visible" || cs.overflowY !== "visible") return true;
  }
  return false;
}

/** Free space above a heading, down to whatever comes before it. */
function roomAbove(h: HTMLElement, root: Element): number {
  const top = h.getBoundingClientRect().top;
  for (let el: Element | null = h; el && el !== root; el = el.parentElement) {
    const prev = el.previousElementSibling;
    if (prev) return top - prev.getBoundingClientRect().bottom;
  }
  return top - root.getBoundingClientRect().top;
}

/**
 * On a page that marks no sections, seat him on its main headings: each h1/h2 in <main> (or the body) that is wide,
 * not inside a dialog, table, form or menu, has room above it and is not clipped. Its parent becomes the
 * host and --gp-desk says where the heading starts inside it.
 */
function markAuto() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-perch="auto"]')) {
    el.removeAttribute("data-perch");
    el.style.removeProperty("--gp-desk");
  }
  if (document.querySelector("[data-perch]")) return;
  const root = pageRoot();
  const used = new Set<HTMLElement>();
  for (const h of root.querySelectorAll<HTMLElement>("h1, h2")) {
    const host = h.parentElement;
    if (!host || used.has(host) || h.closest(SKIP)) continue;
    const r = h.getBoundingClientRect();
    if (r.height === 0 || r.width < 280 || roomAbove(h, root) < MIN_ROOM) continue;
    host.dataset.perch = "auto";
    if (clipped(host, root)) {
      host.removeAttribute("data-perch");
      continue;
    }
    used.add(host);
    host.style.setProperty("--gp-desk", `${h.offsetTop}px`);
  }
}
/** Where the section's "desk" is: the heading's top edge, set per section in buyer.css. */
const deskOf = (h: HTMLElement) => h.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(h).getPropertyValue("--gp-desk")) || 0);

/** The user is typing somewhere: he keeps quiet. */
const busy = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);
};

export function GharPerch({ area }: { area: GharArea }) {
  const path = usePathname();
  const allowed = useSyncExternalStore(subscribe, allowedNow, () => false);
  const [chatOpen, setChatOpen] = useState(false);
  /** Scrolled past the hero and not yet into the footer: the corner stays empty. */
  const [onPage, setOnPage] = useState(false);
  /** The section whose desk is on screen now, -1 for none. */
  const [target, setTarget] = useState(-1);
  /** The section he is drawn on; lags `target` while he ducks. */
  const [shown, setShown] = useState(-1);
  const [up, setUp] = useState(false);
  const [line, setLine] = useState("");
  const [fidget, setFidget] = useState("");
  const look = useRef<SVGGElement | null>(null);
  const greeted = useRef(new Set<number>());
  const sayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onChat = (e: Event) => setChatOpen(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener("ghar-chat", onChat);
    return () => window.removeEventListener("ghar-chat", onChat);
  }, []);

  // Follow the scroll: which section is he on, and is the reader in the sections at all?
  useEffect(() => {
    if (!allowed) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const list = hosts();
      const vh = window.innerHeight;
      let at = -1;
      list.forEach((h, i) => {
        if (deskOf(h) < vh * 0.7) at = i;
      });
      const last = list[list.length - 1];
      const inside = at >= 0 && !!last && last.getBoundingClientRect().bottom > vh * 0.35;
      setOnPage(inside);
      // under the sticky header or above the screen: no seat for him there
      setTarget(inside && deskOf(list[at]) > 110 ? at : -1);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    // a new page: every section gets its hello again
    greeted.current.clear();
    // seat him on this page's headings now, and again when the page's content changes (client
    // navigation, data arriving); his own comings and goings don't count
    let again: ReturnType<typeof setTimeout> | undefined;
    const remark = () => {
      markAuto();
      queue();
    };
    const mo = new MutationObserver((records) => {
      const ours = (n: Node) => n instanceof Element && (n.classList.contains("gp-root") || !!n.closest(".gp-root"));
      if (records.every((r) => ours(r.target) || [...r.addedNodes, ...r.removedNodes].every(ours))) return;
      clearTimeout(again);
      again = setTimeout(remark, 400);
    });
    remark();
    mo.observe(pageRoot(), { childList: true, subtree: true });
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      mo.disconnect();
      clearTimeout(again);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [allowed, path]);

  // One Ghar: tell the corner button whether he is out here.
  const perched = allowed && onPage;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("ghar-perch", { detail: perched }));
  }, [perched]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent("ghar-perch", { detail: false })), []);

  // Duck behind the old desk, then pop up at the new one.
  const want = allowed && !chatOpen ? target : -1;
  useEffect(() => {
    if (want === shown) return;
    const duck = setTimeout(() => setUp(false), 0);
    const move = setTimeout(() => setShown(want), shown === -1 ? 0 : 300);
    return () => {
      clearTimeout(duck);
      clearTimeout(move);
    };
  }, [want, shown]);

  const say = useCallback((text: string) => {
    if (sayTimer.current) clearTimeout(sayTimer.current);
    setLine(text);
    sayTimer.current = setTimeout(() => setLine(""), 4200);
  }, []);
  useEffect(
    () => () => {
      if (sayTimer.current) clearTimeout(sayTimer.current);
    },
    [],
  );

  // Arrive: rise on the next frame, and say hello once per section per visit.
  useEffect(() => {
    if (shown < 0) return;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setUp(true));
    });
    let hello: ReturnType<typeof setTimeout> | undefined;
    if (!greeted.current.has(shown)) {
      const kind = hosts()[shown]?.dataset.perch ?? "";
      hello = setTimeout(() => {
        if (busy()) return;
        greeted.current.add(shown);
        say(pick(LINES[kind] ?? AREA_LINES[area]));
      }, 900);
    }
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(hello);
      if (sayTimer.current) clearTimeout(sayTimer.current);
      setLine("");
    };
  }, [shown, say, area]);

  // Wave hello every time he pops up at a section, once he is all the way up.
  useEffect(() => {
    if (!up) return;
    const start = setTimeout(() => setFidget("f-wave"), 420);
    const stop = setTimeout(() => setFidget((f) => (f === "f-wave" ? "" : f)), 2100);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, [up, shown]);

  // Fidget now and then so he feels alive.
  useEffect(() => {
    if (!up) return;
    let t: ReturnType<typeof setTimeout>;
    let last = "";
    const next = () => {
      t = setTimeout(() => {
        if (!document.hidden) {
          last = pick(FIDGETS.filter((f) => f !== last));
          setFidget(last);
          t = setTimeout(() => {
            setFidget("");
            next();
          }, 1500);
        } else next();
      }, 4000 + Math.random() * 5000);
    };
    next();
    return () => {
      clearTimeout(t);
      setFidget("");
    };
  }, [up]);

  // His eyes follow the pointer, like the corner Ghar's.
  useEffect(() => {
    if (!up) return;
    let raf = 0;
    let px = 0;
    let py = 0;
    const aim = () => {
      raf = 0;
      const el = look.current;
      const svg = el?.ownerSVGElement;
      if (!el || !svg) return;
      const r = svg.getBoundingClientRect();
      const dx = px - (r.left + r.width / 2);
      const dy = py - (r.top + r.height * 0.55);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 260);
      el.style.transform = `translate(${((dx / d) * k * 5).toFixed(2)}px,${((dy / d) * k * 3.5).toFixed(2)}px)`;
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!raf) raf = requestAnimationFrame(aim);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [up]);

  const host = shown >= 0 ? hosts()[shown] : undefined;
  if (!host) return null;

  const openChat = () => window.dispatchEvent(new Event("ghar-open"));
  const sendHome = () => {
    try {
      localStorage.setItem(OFF_KEY, "off");
    } catch {
      // private mode: he still goes back for this visit
    }
    window.dispatchEvent(new Event(PREF_EVENT));
    // the corner Ghar pops back in about a second later; he says goodbye from there
    setTimeout(() => window.dispatchEvent(new CustomEvent("ghar-say", { detail: "Okay, I'll wait down here 👋" })), 1300);
  };

  const side = shown % 2 ? "r" : "l";
  return createPortal(
    <div className={`mkt gp-root ${side}${up ? " up" : ""}`}>
      <div className={`gp-in ${line ? "g-talk" : ""} ${fidget}`}>
        <button type="button" className="gp-ghost" aria-label="Chat with Ghar, the LEADS helper" onClick={openChat}>
          <GharSvg pose="desk" lookRef={look} />
        </button>
        <button type="button" className="gp-x" aria-label="Send Ghar back to the corner" onClick={sendHome}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        {line && up && (
          <div className="gp-say" role="status">
            {line}
          </div>
        )}
      </div>
    </div>,
    host,
  );
}
