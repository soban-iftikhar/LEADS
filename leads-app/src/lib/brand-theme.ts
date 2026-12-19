/**
 * The theme an admin picks (Website > Theme, DR-65): two colours, from which every brand token of
 * tokens.css and buyer.css follows. The stylesheets hold the original look; `themeCss` writes the
 * same token names over it, so components never know which theme is on.
 *
 * Each token keeps its own lightness (in OKLCH) and takes the hue of the chosen colour, so text
 * stays as readable as it was designed. Where a colour sits on another one, the contrast is
 * checked and corrected. White, page greys and status colours (errors, live) never change.
 */

export type BrandTheme = { primary: string; secondary: string };
export const DEFAULT_THEME: BrandTheme = { primary: "#F2C230", secondary: "#17150F" };

/** Ready pairs on the Theme page. */
export const PRESETS: { name: string; theme: BrandTheme }[] = [
  { name: "Yellow and black", theme: DEFAULT_THEME },
  { name: "Orange and navy", theme: { primary: "#FF5B1F", secondary: "#0B1526" } },
  { name: "Green and forest", theme: { primary: "#2FBF71", secondary: "#0E2A1E" } },
  { name: "Blue and midnight", theme: { primary: "#2563EB", secondary: "#0F172A" } },
  { name: "Teal and slate", theme: { primary: "#14B8A6", secondary: "#1E293B" } },
  { name: "Purple and plum", theme: { primary: "#8B5CF6", secondary: "#1E1433" } },
];

// ---------------------------------------------------------------- colour maths

type Vec = [number, number, number];

/** "f2c230", "#fc3" or "#F2C230" as "#F2C230"; null when it is not a colour. */
export function normalHex(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return `#${h.toUpperCase()}`;
}

const linear = (hex: string) => [1, 3, 5].map((i) => {
  const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}) as Vec;

function toHex(rgb: Vec): string {
  const channel = (v: number) => {
    const c = Math.min(1, Math.max(0, v));
    return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
  };
  return `#${rgb.map(channel).join("")}`.toUpperCase();
}

type Lch = { l: number; c: number; h: number };

function lch(hex: string): Lch {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(x, y), h: Math.atan2(y, x) };
}

/** Back to a screen colour; a colour the screen can't show loses saturation, never lightness. */
function fromLch({ l, c, h }: Lch): string {
  const L = Math.min(1, Math.max(0, l));
  for (let k = c; ; k = k < 0.002 ? 0 : k * 0.95) {
    const x = k * Math.cos(h);
    const y = k * Math.sin(h);
    const p = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const q = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
    const rgb: Vec = [4.0767416621 * p - 3.3077115913 * q + 0.2309699292 * s, -1.2684380046 * p + 2.6097574011 * q - 0.3413193965 * s, -0.0041960863 * p - 0.7034186147 * q + 1.707614701 * s];
    if (k === 0 || rgb.every((v) => v > -0.001 && v < 1.001)) return toHex(rgb);
  }
}

const luminance = (hex: string) => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast of two colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const readable = (c: string, on: string[], ratio: number) => on.every((b) => contrast(c, b) >= ratio);

/** `color`, made lighter (on dark) or darker (on light) until it reads on every background. */
function ensure(color: string, on: string[], ratio: number): string {
  const step = luminance(on[0]!) < 0.18 ? 0.01 : -0.01;
  const base = lch(color);
  let out = color;
  for (let l = base.l; !readable(out, on, ratio) && l > 0 && l < 1; ) out = fromLch({ ...base, l: (l += step) });
  return out;
}

/** Black or white, whichever reads on a fill; `ink` instead of pure black when it reads too. */
function textOn(fill: string, ink: string): string {
  if (contrast(ink, fill) >= 4.5) return ink;
  return contrast("#FFFFFF", fill) >= 4.5 ? "#FFFFFF" : "#000000";
}

// ---------------------------------------------------------------- checks

/** What is wrong with a pair, by field. Anything that passes gives a readable site. */
export function themeProblems({ primary, secondary }: BrandTheme): Partial<Record<keyof BrandTheme, string>> {
  if (contrast(primary, "#FFFFFF") < 1.25) return { primary: "Too light. Buttons would disappear on a white page" };
  if (contrast(secondary, "#FFFFFF") < 7) return { secondary: "Choose a darker colour. White text has to be readable on it" };
  if (contrast(primary, secondary) < 1.5) return { primary: "Too close to the secondary colour" };
  return {};
}

export const isDefaultTheme = (t: BrandTheme) => t.primary === DEFAULT_THEME.primary && t.secondary === DEFAULT_THEME.secondary;

// ---------------------------------------------------------------- tokens

type Tokens = Record<string, string>;
export type Palette = { light: Tokens; dark: Tokens; buyerLight: Tokens; buyerDark: Tokens };

/** Every token that follows the two colours. For the original pair it gives the values in the stylesheets (tested). */
export function palette({ primary: P, secondary: S }: BrandTheme): Palette {
  const [p0, s0, p1, s1] = [DEFAULT_THEME.primary, DEFAULT_THEME.secondary, P, S].map(lch) as [Lch, Lch, Lch, Lch];

  /** A shade of the primary: its own lightness, the new hue. */
  const tint = (was: string) => (P === DEFAULT_THEME.primary ? was : fromLch({ l: lch(was).l, c: lch(was).c * (p1.c / p0.c), h: p1.h }));
  /** A fill next to the primary: as much lighter or darker than it as before. */
  const fill = (was: string) => (P === DEFAULT_THEME.primary ? was : fromLch({ l: p1.l + lch(was).l - p0.l, c: lch(was).c * (p1.c / p0.c), h: p1.h }));
  /** A black, charcoal or warm grey: its own lightness with a hint of the new secondary. */
  const dark = (was: string) => {
    if (S === DEFAULT_THEME.secondary) return was;
    const o = lch(was);
    return fromLch({ l: o.l, c: Math.min(o.c * (s1.c / s0.c), o.l > 0.6 ? 0.02 : 0.045), h: s1.h });
  };
  /** Hover of the primary: the usual step, or the other way when the text on it would get weak. */
  const hover = (was: string, base: string, on: string) => {
    const usual = fill(was);
    return contrast(on, usual) >= 4.5 ? usual : fromLch({ ...lch(base), l: lch(base).l + (luminance(on) > 0.5 ? -0.05 : 0.05) });
  };
  /** See-through layer on the primary, under its text. */
  const veil = (on: string, was: string, strong: boolean) => (luminance(on) > 0.5 ? `rgba(0, 0, 0, ${strong ? ".28" : ".18"})` : was);

  // light
  const ink = contrast(S, "#FFFFFF") >= 14 ? S : dark("#17150F");
  const onM = textOn(P, ink);
  const soft = tint("#FBF1CF");
  const onDark = ensure(P, [S, ink], 4.5);
  const light: Tokens = {
    "--bg": "#F4F4F1",
    "--surface": "#FFFFFF",
    "--surface-2": "#ECECE7",
    "--line": "#DEDED7",
    "--line-2": "#C8C8BF",
    "--ink": ink,
    "--ink-2": ensure(dark("#45423A"), ["#ECECE7"], 7),
    "--ink-3": ensure(dark("#625F55"), ["#ECECE7"], 4.5),
    "--mark": S,
    "--m": P,
    "--m-h": hover("#E5B21A", P, onM),
    "--m-str": ensure(tint("#A07800"), ["#F4F4F1"], 3),
    "--m-ink": ensure(tint("#7A5B00"), ["#F4F4F1", soft], 4.5),
    "--m-soft": soft,
    "--m-tint": tint("#F6DE8A"),
    "--m-mid": fill("#D9A919"),
    "--on-m": onM,
    "--m-on-dark": onDark,
    "--m-on-ink": onDark,
    "--m-veil": veil(onM, "rgba(255, 255, 255, .35)", false),
    "--m-veil-h": veil(onM, "rgba(255, 255, 255, .6)", true),
    "--glow": tint("#FFE58A"),
    "--panel": S,
    "--on-panel": dark("#F2EFE6"),
    "--bot-face": tint("#FFF3C4"),
    "--car-c-top": fill("#F4CF5C"),
    "--car-c-side": fill("#D9AE2E"),
    "--car-c-front": fill("#BF9520"),
    "--rail-bg": S,
    "--rail-ink": ensure(dark("#C9C4B6"), [S], 7),
    "--rail-mute": ensure(dark("#8A8578"), [S], 4.5),
    "--rail-head": dark("#F2EFE6"),
    ...series(fill("#E3AE17"), dark("#1D1B16"), LIGHT_SERIES),
  };

  // dark
  const bg = dark("#121110");
  const inkD = dark("#F2EFE6");
  const railD = dark("#1F1D19");
  const panelD = dark("#1A1916");
  const softD = tint("#2A2410");
  // a dark primary is lifted until it stands out on the night cards (buyer.css has the lightest ones)
  const mD = ensure(P, [dark("#262522")], 3);
  const onMD = textOn(mD, bg);
  const nightShade = (was: string) => (mD === P ? fill(was) : fromLch({ ...lch(mD), l: lch(mD).l + lch(was).l - p0.l }));
  const hoverD = nightShade("#FFD44D");
  const night: Tokens = {
    "--bg": bg,
    "--surface": panelD,
    "--surface-2": dark("#22201C"),
    "--line": dark("#2E2B26"),
    "--line-2": dark("#3D3A33"),
    "--ink": inkD,
    "--ink-2": dark("#C9C4B6"),
    "--ink-3": ensure(dark("#9D988B"), [dark("#22201C")], 4.5),
    "--mark": S,
    "--m": mD,
    "--m-h": contrast(onMD, hoverD) >= 4.5 ? hoverD : fromLch({ ...lch(mD), l: lch(mD).l + (luminance(onMD) > 0.5 ? -0.05 : 0.05) }),
    "--m-str": mD,
    "--m-ink": ensure(nightShade("#F5CF5A"), [dark("#22201C"), softD], 4.5),
    "--m-soft": softD,
    "--m-tint": tint("#4A3D12"),
    "--m-mid": nightShade("#B88E14"),
    "--on-m": onMD,
    "--m-on-dark": ensure(mD, [railD, panelD, S], 4.5),
    "--m-on-ink": ensure(mD, [inkD], 4.5),
    "--m-veil": veil(onMD, "rgba(0, 0, 0, .12)", false),
    "--m-veil-h": veil(onMD, "rgba(255, 255, 255, .6)", true),
    "--glow": light["--glow"]!,
    "--panel": panelD,
    "--on-panel": inkD,
    "--bot-face": light["--glow"]!,
    "--car-c-top": light["--car-c-top"]!,
    "--car-c-side": light["--car-c-side"]!,
    "--car-c-front": light["--car-c-front"]!,
    "--rail-bg": railD,
    "--rail-ink": dark("#C9C4B6"),
    "--rail-mute": ensure(dark("#8A8578"), [railD], 4.5),
    "--rail-head": inkD,
    ...series(nightShade("#E3AE17"), dark("#E8E5DD"), DARK_SERIES),
  };

  // buyer site
  const black = S === DEFAULT_THEME.secondary ? "#141413" : S;
  const text = S === DEFAULT_THEME.secondary ? "#141413" : ink;
  const buyerLight: Tokens = {
    "--b-ink": text,
    "--b-ink2": ensure(dark("#45453F"), ["#ECECE8"], 7),
    "--b-ink3": ensure(dark("#66665F"), ["#ECECE8"], 4.5),
    "--b-dark": black,
    "--b-mark": black,
    "--b-on-y": onM === ink ? text : onM,
    "--b-on-d2": ensure(dark("#D9D9D3"), [black], 4.5),
    "--b-on-d3": ensure(dark("#BDBDB5"), [black], 4.5),
  };
  const buyerDark: Tokens = {
    "--b-bg": bg,
    "--b-g1": dark("#1B1A17"),
    "--b-g2": dark("#24231F"),
    "--b-g3": dark("#171614"),
    "--b-line": dark("#2F2E29"),
    "--b-line2": dark("#44433D"),
    "--b-ink": dark("#F4F4F1"),
    "--b-ink2": dark("#CFCFC8"),
    "--b-ink3": dark("#A5A59D"),
    "--b-dark": "#000000",
    "--b-mark": black,
    "--b-on-y": isDefaultTheme({ primary: P, secondary: S }) ? text : onMD,
    "--b-on-d2": dark("#D9D9D3"),
    "--b-on-d3": dark("#BDBDB5"),
    "--b-card": dark("#262522"),
    "--b-card-g1": dark("#302F2B"),
    "--b-card-g2": dark("#3A3934"),
    "--b-card-line": dark("#3D3C37"),
    "--b-card-line2": dark("#4D4C46"),
  };
  return { light, dark: night, buyerLight, buyerDark };
}

const LIGHT_SERIES = { "--c3": "#365670", "--c4": "#3F6B2E", "--c5": "#C27A2C", "--c6": "#6B5BA8", "--c7": "#2E8C83" };
const DARK_SERIES = { "--c3": "#9DB6CC", "--c4": "#9DBB83", "--c5": "#C27A2C", "--c6": "#B3A6E0", "--c7": "#2E8C83" };

/** Chart lines: the first two follow the theme; a fixed one that looks like the first becomes the old yellow. */
function series(c1: string, c2: string, fixed: Record<string, string>): Tokens {
  const far = (a: string, b: string) => {
    const [x, y] = [lch(a), lch(b)];
    return Math.hypot(x.l - y.l, x.c * Math.cos(x.h) - y.c * Math.cos(y.h), x.c * Math.sin(x.h) - y.c * Math.sin(y.h));
  };
  const [near] = Object.entries(fixed).sort((a, b) => far(a[1], c1) - far(b[1], c1))[0]!;
  const swap = far(fixed[near]!, c1) < 0.1 && far("#E3AE17", c1) > 0.1;
  return { "--c1": c1, "--c2": c2, ...fixed, ...(swap ? { [near]: "#E3AE17" } : {}) };
}

// ---------------------------------------------------------------- output

const block = (selector: string, tokens: Tokens) => `${selector}{${Object.entries(tokens).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/**
 * The stylesheet that puts a theme over the original, "" for the original itself. The selectors are
 * stronger than those in tokens.css and buyer.css, so it wins wherever it lands in the page, and the
 * light values never reach the dark theme.
 */
export function themeCss(theme: BrandTheme): string {
  if (isDefaultTheme(theme)) return "";
  const p = palette(theme);
  const [day, night] = ['html:root:not([data-theme="dark"])', 'html:root[data-theme="dark"]'];
  const hoverY = { "--b-yh": "var(--m-h)" };
  return [block(day, p.light), block(night, p.dark), block(`${day} [data-site="buyer"]`, { ...p.buyerLight, ...hoverY }), block(`${night} [data-site="buyer"]`, { ...p.buyerDark, ...hoverY })].join("");
}

/** The LEADS mark as a file: browser tab icon and the logo search engines read. */
export function markSvg(theme: BrandTheme): string {
  const { light } = palette(theme);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="${light["--m"]}"/><path d="M11 19.5 17.5 13 24 19.5V31h13v6H11z" fill="${light["--on-m"]}"/><circle cx="32" cy="20" r="5" fill="${light["--m-tint"]}"/></svg>`;
}
