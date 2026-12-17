"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { CHAT_LIMITS, type ChatTurn } from "@/lib/chatbot";
import { answerFor, DOORS, GREETINGS, QUICK_CHIPS, splitFollowUps, type GharArea } from "./ghar-faq";

type Msg = { from: "bot" | "me"; text: string; href?: string; linkLabel?: string; follow?: string[]; tool?: "marla" };

/** A reply from a server-side helper: text, and optionally a page to open. */
export type GharAnswer = { text: string; href?: string; linkLabel?: string };
type Mood = "" | "sleep" | "shock";

const MARLA_ASK = /marla|kanal|sq\.?\s?ft|square f|size/i;
const SQFT_PER_MARLA = 225; // the platform standard (config), shown on every listing
const ICONS: Record<string, string> = {
  tag: "M3 12V4h8l9 9-8 8-9-9zM7.5 8.5h.01",
  people: "M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 20v-1a4 4 0 0 0-3-3.9M16 5.1a3 3 0 0 1 0 5.8",
  shield: "M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6zM9 12l2 2 4-4",
  refresh: "M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5",
  key: "M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4",
  msg: "M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  ruler: "M21.3 8.7 8.7 21.3a1 1 0 0 1-1.4 0L2.7 16.7a1 1 0 0 1 0-1.4L15.3 2.7a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4zM7.5 10.5l2 2M10.5 7.5l2 2M13.5 4.5l2 2M4.5 13.5l2 2",
  doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
};

function DoorIcon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.msg} />
    </svg>
  );
}

/** An instant size converter that appears inside an answer about marla, kanal or square feet. */
function MarlaCard() {
  const [val, setVal] = useState("10");
  const [unit, setUnit] = useState<"marla" | "kanal" | "sqft">("marla");
  const n = Number.parseFloat(val);
  const sqft = Number.isFinite(n) && n > 0 ? n * (unit === "marla" ? SQFT_PER_MARLA : unit === "kanal" ? SQFT_PER_MARLA * 20 : 1) : 0;
  const fmt = (x: number) => (x >= 100 ? Math.round(x).toLocaleString("en-PK") : x.toFixed(2).replace(/\.?0+$/, ""));
  return (
    <div className="gx-conv" role="group" aria-label="Size converter">
      <div className="gx-conv-in">
        <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label="Size" />
        {(["marla", "kanal", "sqft"] as const).map((u) => (
          <button key={u} type="button" className={unit === u ? "on" : ""} onClick={() => setUnit(u)}>
            {u === "sqft" ? "sq ft" : u}
          </button>
        ))}
      </div>
      <div className="gx-conv-out">
        <span>{fmt(sqft / SQFT_PER_MARLA)} marla</span>
        <span>{fmt(sqft / SQFT_PER_MARLA / 20)} kanal</span>
        <span>{fmt(sqft)} sq ft</span>
      </div>
      <small>LEADS counts 1 marla as {SQFT_PER_MARLA} sq ft. Some societies use 272.</small>
    </div>
  );
}

/** The house-shaped robot. `lookRef` gets the eye group so the pointer can steer it. */
function GharSvg({ lookRef, className }: { lookRef?: Ref<SVGGElement>; className?: string }) {
  return (
    <svg className={`ghar ${className ?? ""}`} viewBox="0 0 120 124" aria-hidden="true">
      <ellipse className="shd" cx="60" cy="118" rx="30" ry="4.5" style={{ fill: "var(--hard)" }} />
      <g className="fl">
        <g style={{ fill: "var(--line-2)" }}>
          <circle className="smk" cx="33" cy="12" r="4" />
          <circle className="smk" cx="33" cy="12" r="4" />
          <circle className="smk" cx="33" cy="12" r="4" />
        </g>
        {/* chimney */}
        <rect x="27" y="17" width="12" height="22" rx="2.5" style={{ fill: "var(--bot-body)", stroke: "var(--bot-line)", strokeWidth: 4 }} />
        <rect x="24" y="14" width="18" height="6" rx="2" style={{ fill: "var(--bot-line)" }} />
        {/* weathervane: a map pin */}
        <g className="pin">
          <path d="M86 34V22" style={{ stroke: "var(--bot-line)", strokeWidth: 4, strokeLinecap: "round" }} />
          <circle className="ping" cx="86" cy="12" r="7" style={{ fill: "none", stroke: "var(--m)", strokeWidth: 3 }} />
          <path className="pin-h" d="M86 23c-5-6-8-9-8-13a8 8 0 0 1 16 0c0 4-3 7-8 13z" style={{ fill: "var(--m)", stroke: "var(--bot-line)", strokeWidth: 3.4, strokeLinejoin: "round" }} />
          <circle cx="86" cy="10" r="2.6" style={{ fill: "var(--bot-line)" }} />
        </g>
        {/* roof with tile rows */}
        <path d="M6 56 60 14l54 42z" style={{ fill: "var(--m)", stroke: "var(--bot-line)", strokeWidth: 5, strokeLinejoin: "round" }} />
        <path d="M22 46h76M33 37h54M45 28h30" style={{ fill: "none", stroke: "var(--bot-line)", strokeWidth: 2.4, strokeLinecap: "round", opacity: 0.22 }} />
        <path d="M30 42 55 23" style={{ stroke: "white", strokeWidth: 3.5, strokeLinecap: "round", opacity: 0.5 }} />
        {/* walls, side shutters */}
        <rect x="20" y="48" width="80" height="60" rx="18" style={{ fill: "var(--bot-body)", stroke: "var(--bot-line)", strokeWidth: 5 }} />
        <rect className="cup" x="9" y="60" width="11" height="32" rx="5.5" style={{ fill: "var(--bot-line)" }} />
        <rect className="cup" x="100" y="60" width="11" height="32" rx="5.5" style={{ fill: "var(--bot-line)" }} />
        {/* night glass, lit windows are the eyes */}
        <rect x="28" y="57" width="64" height="34" rx="12" style={{ fill: "var(--bot-eye)", stroke: "var(--bot-line)", strokeWidth: 3 }} />
        <path d="M34 63q4-3 10-3" style={{ fill: "none", stroke: "white", strokeWidth: 2.6, strokeLinecap: "round", opacity: 0.35 }} />
        <g className="look" ref={lookRef}>
          <g className="eo">
            <circle cx="46" cy="74" r="12" style={{ fill: "var(--m)", opacity: 0.16 }} />
            <circle cx="74" cy="74" r="12" style={{ fill: "var(--m)", opacity: 0.16 }} />
            <rect className="eye" x="41" y="66" width="10" height="15" rx="4.5" style={{ fill: "var(--m)" }} />
            <rect className="eye" x="69" y="66" width="10" height="15" rx="4.5" style={{ fill: "var(--m)" }} />
            <path d="M46 66v15M41 73.5h10M74 66v15M69 73.5h10" style={{ stroke: "var(--bot-eye)", strokeWidth: 1.3, opacity: 0.55 }} />
          </g>
          <g className="eh" style={{ fill: "none", stroke: "var(--m)", strokeWidth: 3.4, strokeLinecap: "round" }}>
            <path d="M40 76q6-8 12 0M68 76q6-8 12 0" />
          </g>
        </g>
        <g className="ec" style={{ fill: "none", stroke: "var(--m)", strokeWidth: 3.4, strokeLinecap: "round" }}>
          <path d="M40 74q6 4 12 0M68 74q6 4 12 0" />
        </g>
        <path className="m-smile" d="M54 85q6 3.5 12 0" style={{ fill: "none", stroke: "var(--m)", strokeWidth: 2.6, strokeLinecap: "round" }} />
        <ellipse className="m-o" cx="60" cy="85" rx="3.2" ry="3" style={{ fill: "var(--m)" }} />
        {/* front door */}
        <path d="M52 108v-9a8 8 0 0 1 16 0v9z" style={{ fill: "var(--m)", stroke: "var(--bot-line)", strokeWidth: 3.2, strokeLinejoin: "round" }} />
        <circle cx="64" cy="102.5" r="1.4" style={{ fill: "var(--bot-line)" }} />
        <g className="zz" style={{ font: "800 14px var(--font-sans)", fill: "var(--ink)" }}>
          <text x="100" y="40">z</text>
          <text x="107" y="30">z</text>
        </g>
      </g>
    </svg>
  );
}

type Props = {
  area: GharArea;
  cities?: string[];
  /** Answers from the server instead of the built-in rules (the admin assistant). */
  answer?: (question: string) => Promise<GharAnswer>;
  /** Subtitle in the chat header. */
  tagline?: string;
};

/** Streams a reply from /api/chatbot, calling `onText` with the full text so far. Resolves false when AI is unavailable. */
async function askAi(area: GharArea, history: ChatTurn[], onText: (t: string) => void): Promise<boolean> {
  if (area === "admin") return false;
  try {
    const res = await fetch("/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ area, messages: history.slice(-CHAT_LIMITS.historyMessages) }),
    });
    if (!res.ok || !res.body) return false;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      onText(text);
    }
    return text.trim().length > 0;
  } catch {
    return false;
  }
}

export function Ghar({ area, cities, answer, tagline = "LEADS helper · replies in seconds" }: Props) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([{ from: "bot", text: GREETINGS[area].hello }]);
  const [typing, setTyping] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [mood, setMood] = useState<Mood>("");
  const [shy, setShy] = useState(false);
  const [bubble, setBubble] = useState("");
  const [dotSeen, setDotSeen] = useState(false);

  const looks = useRef<(SVGGElement | null)[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(open);
  const moodRef = useRef(mood);
  const shyRef = useRef(shy);
  const shySaid = useRef(false);
  useEffect(() => {
    openRef.current = open;
    moodRef.current = mood;
    shyRef.current = shy;
  });

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const talk = useCallback((text: string, ms = 4500) => {
    if (openRef.current) return;
    if (sayTimer.current) clearTimeout(sayTimer.current);
    setBubble(text);
    sayTimer.current = setTimeout(() => setBubble(""), ms);
  }, []);

  // Pointer tracking: eyes follow, idle sleep, wake-up joke.
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let px = 0;
    let py = 0;
    let lastMove = Date.now();
    const aim = () => {
      raf = 0;
      for (const el of looks.current) {
        if (!el || !el.isConnected || !el.ownerSVGElement) continue;
        const r = el.ownerSVGElement.getBoundingClientRect();
        if (!r.width) continue;
        const dx = px - (r.left + r.width / 2);
        const dy = py - (r.top + r.height * 0.6);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 260);
        el.style.transform = `translate(${((dx / d) * k * 5.5).toFixed(2)}px,${((dy / d) * k * 4).toFixed(2)}px)`;
      }
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      lastMove = Date.now();
      if (moodRef.current === "sleep") {
        setMood("shock");
        talk("I wasn't sleeping! Promise.", 3000);
        later(() => setMood((m) => (m === "shock" ? "" : m)), 1100);
      }
      if (!reduce && !raf) raf = requestAnimationFrame(aim);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const nap = setInterval(() => {
      if (!document.hidden && !openRef.current && !moodRef.current && !shyRef.current && Date.now() - lastMove > 25000) {
        setMood("sleep");
      }
    }, 3000);
    return () => {
      window.removeEventListener("pointermove", onMove);
      clearInterval(nap);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [later, talk]);

  // Opening line, then clean up every timer on unmount.
  useEffect(() => {
    const t = timers.current;
    const first = GREETINGS[area].bubble;
    if (first) later(() => talk(first.text, first.ms), first.delay);
    return () => {
      t.forEach(clearTimeout);
      if (sayTimer.current) clearTimeout(sayTimer.current);
    };
  }, [area, later, talk]);

  // Auth pages: he closes his eyes while a hidden password field has focus.
  useEffect(() => {
    if (area !== "auth") return;
    const isHiddenPw = (el: EventTarget | null) => el instanceof HTMLInputElement && el.type === "password";
    const onIn = (e: FocusEvent) => {
      if (!isHiddenPw(e.target)) return;
      setShy(true);
      if (!shySaid.current) {
        shySaid.current = true;
        talk("Typing a password? I'm not looking.", 3200);
      }
    };
    const onOut = () => setShy(false);
    // the show/hide toggle swaps the type while focused; re-check on every click too
    const onClick = () => setShy(isHiddenPw(document.activeElement));
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      document.removeEventListener("click", onClick);
    };
  }, [area, talk]);

  // Page cues: other islands can ask him to say something; on the landing he notices the lamp.
  useEffect(() => {
    const onSay = (e: Event) => talk(String((e as CustomEvent<string>).detail), 5000);
    const onTheme = (e: Event) => {
      const dark = (e as CustomEvent<string>).detail === "dark";
      later(() => talk(dark ? "Who turned off the lights?" : "Ahh, daylight. Much better.", 3600), 900);
    };
    window.addEventListener("ghar-say", onSay);
    if (area === "marketing") window.addEventListener("leads-theme", onTheme);
    return () => {
      window.removeEventListener("ghar-say", onSay);
      window.removeEventListener("leads-theme", onTheme);
    };
  }, [area, later, talk]);

  useEffect(() => {
    const b = bodyRef.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [msgs.length, typing]);

  const toggle = () => {
    const next = !open;
    if (sayTimer.current) clearTimeout(sayTimer.current);
    setBubble("");
    setOpen(next);
    setDotSeen(true);
    setMood("");
    if (next) later(() => inputRef.current?.focus(), 80);
  };

  const ask = (text: string) => {
    const q = text.trim();
    if (!q || typing) return;
    setMsgs((m) => [...m, { from: "me", text: q }]);
    setTyping(true);
    if (answer) {
      answer(q)
        .catch((): GharAnswer => ({ text: "I couldn't reach the server. Try again in a moment." }))
        .then((a) => {
          setMsgs((m) => [...m, { from: "bot", text: a.text, href: a.href, linkLabel: a.linkLabel }]);
          setTyping(false);
        });
      return;
    }
    // AI first: the text grows as Gemini writes it. If that is unavailable, the built-in rules answer.
    const history: ChatTurn[] = [...msgs.filter((m, i) => i > 0 || m.from === "me").map((m): ChatTurn => ({ role: m.from === "me" ? "user" : "model", text: m.text })), { role: "user", text: q.slice(0, CHAT_LIMITS.messageChars) }];
    let started = false;
    const tool = MARLA_ASK.test(q) ? "marla" : undefined;
    askAi(area, history, (t) => {
      const { body, follow } = splitFollowUps(t);
      const msg: Msg = { from: "bot", text: body, follow, tool };
      if (!started) {
        started = true;
        setTyping(false);
        setSpeaking(true);
        setMsgs((m) => [...m, msg]);
      } else setMsgs((m) => [...m.slice(0, -1), msg]);
    }).then((ok) => {
      setSpeaking(false);
      if (ok) return setTyping(false);
      if (started) return;
      const a = answerFor(area, q, cities);
      later(() => {
        setMsgs((m) => [...m, { from: "bot", text: a, tool }]);
        setTyping(false);
      }, 500 + Math.min(a.length * 8, 800));
    });
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    const v = inputRef.current?.value ?? "";
    if (inputRef.current) inputRef.current.value = "";
    ask(v);
  };

  const gharCls = typing || speaking ? "g-talk" : shy ? "g-shy" : mood ? `g-${mood}` : "";
  const unread = !dotSeen && !open ? "unread" : "";

  return (
    <div className="bot">
      {open && (
        <div className="chat" role="dialog" aria-label="Chat with Ghar">
          <div className="chat-h">
            <span className="mini">
              <GharSvg className="g-happy" lookRef={(el) => { looks.current[1] = el; }} />
            </span>
            <div style={{ lineHeight: 1.25 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Ghar</div>
              <div style={{ fontSize: 12.5, opacity: 0.75 }}>{tagline}</div>
            </div>
            <button type="button" className="x" aria-label="Close chat" onClick={toggle}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="chat-b" ref={bodyRef} aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.from === "bot" ? "bot-m" : "me-m"}`}>
                {m.text}
                {m.tool === "marla" && <MarlaCard />}
                {m.href && (
                  <Link className="go" href={m.href} onClick={toggle}>
                    {m.linkLabel ?? "Open"} →
                  </Link>
                )}
              </div>
            ))}
            {msgs.length === 1 && DOORS[area].length > 0 && (
              <div className="gx-doors">
                {DOORS[area].map((d) => (
                  <button key={d.title} type="button" className="gx-door" onClick={() => ask(d.ask)}>
                    <span className="gx-ic"><DoorIcon name={d.icon} /></span>
                    <b>{d.title}</b>
                    <span>{d.sub}</span>
                  </button>
                ))}
              </div>
            )}
            {typing && (
              <div className="typing" aria-label="Ghar is typing">
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
          <div className="chips">
            {(msgs.length === 1 && DOORS[area].length > 0 ? [] : !typing && !speaking && msgs[msgs.length - 1].follow?.length ? msgs[msgs.length - 1].follow! : QUICK_CHIPS[area].slice(0, 4)).map((label) => (
              <button key={label} type="button" className="qc" onClick={() => ask(label)}>
                {label}
              </button>
            ))}
          </div>
          <form className="chat-f" onSubmit={send}>
            <input ref={inputRef} type="text" placeholder={GREETINGS[area].placeholder} aria-label="Message Ghar" autoComplete="off" />
            <button type="submit" aria-label="Send">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>
        </div>
      )}
      {bubble && !open && (
        <div className="bot-say" role="status">
          {bubble}
        </div>
      )}
      <button
        type="button"
        className="bot-btn"
        aria-label={open ? "Close chat with Ghar" : "Chat with Ghar, the LEADS helper"}
        aria-expanded={open}
        onClick={toggle}
      >
        <span className={`g-wrap ${gharCls} ${unread}`} style={{ display: "block", width: "100%", height: "100%" }}>
          <GharSvg lookRef={(el) => { looks.current[0] = el; }} />
        </span>
      </button>
    </div>
  );
}
