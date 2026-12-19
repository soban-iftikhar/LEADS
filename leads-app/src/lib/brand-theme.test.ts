import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrast, DEFAULT_THEME, markSvg, normalHex, palette, PRESETS, themeCss, themeProblems, type BrandTheme } from "./brand-theme";

const css = (file: string) => readFileSync(path.join(__dirname, "../styles", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The values a stylesheet gives its tokens under selectors that match. */
function tokensIn(file: string, matches: (selector: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, selector, body] of css(file).matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (matches(selector!.trim())) for (const [, k, v] of body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) out[k!] = v!.trim();
  return out;
}
const plain = (v: string) => v.toUpperCase().replace(/\s/g, "");

// a wide sweep: every hue, pale to deep, with dark partners
const PRIMARIES = ["#FF0000", "#FF5B1F", "#F2C230", "#FFE600", "#7ED321", "#16A34A", "#14B8A6", "#00E5FF", "#2563EB", "#1E3A8A", "#4C1D95", "#8B5CF6", "#EC4899", "#9F1239", "#78716C", "#111111", "#BBBBBB", "#E8C9A0"];
const SECONDARIES = ["#000000", "#17150F", "#0B1526", "#1E3A8A", "#14532D", "#4C0519", "#1E1433", "#374151", "#3B0764"];
const PAIRS: BrandTheme[] = PRIMARIES.flatMap((primary) => SECONDARIES.map((secondary) => ({ primary, secondary }))).filter((t) => !Object.keys(themeProblems(t)).length);

describe("brand theme", () => {
  it("gives the stylesheets' own values for the original pair, and no css", () => {
    const p = palette(DEFAULT_THEME);
    const root = tokensIn("tokens.css", (s) => s.includes(":root"));
    const sheets = [
      [p.light, root],
      [p.dark, { ...root, ...tokensIn("tokens.css", (s) => s === '[data-theme="dark"]') }],
      [p.buyerLight, tokensIn("buyer.css", (s) => s === '[data-site="buyer"]')],
      [p.buyerDark, { ...tokensIn("buyer.css", (s) => s === '[data-site="buyer"]'), ...tokensIn("buyer.css", (s) => s === '[data-theme="dark"] [data-site="buyer"]') }],
    ] as const;
    for (const [ours, sheet] of sheets) {
      const want = Object.fromEntries(Object.keys(ours).map((k) => [k, plain(resolve(k, sheet))]));
      expect(Object.fromEntries(Object.entries(ours).map(([k, v]) => [k, plain(v)]))).toEqual(want);
    }
    expect(themeCss(DEFAULT_THEME)).toBe("");
  });

  it("leaves no signboard yellow or black written out in the styles", () => {
    for (const file of ["marketing.css", "auth.css", "app.css", "extras.css", "admin.css", "ghar-chat.css"]) expect(css(file).match(/#(F2C230|17150F|FFE58A|FFF3C4|141413)\b/gi) ?? [], file).toEqual([]);
  });

  it("keeps text readable for any pair it accepts", () => {
    expect(PAIRS.length).toBeGreaterThan(100);
    const weak: string[] = [];
    for (const t of PAIRS) {
      const { light: l, dark: d, buyerLight: bl, buyerDark: bd } = palette(t);
      const need = (name: string, a: string, b: string, ratio: number) => contrast(a, b) < ratio && weak.push(`${t.primary}/${t.secondary} ${name} ${contrast(a, b).toFixed(2)}`);
      for (const [mode, v] of [["light", l], ["dark", d]] as const) {
        for (const bg of ["--bg", "--surface", "--surface-2"]) {
          need(`${mode} ink on ${bg}`, v["--ink"]!, v[bg]!, 7);
          need(`${mode} ink-2 on ${bg}`, v["--ink-2"]!, v[bg]!, 4.5);
          need(`${mode} ink-3 on ${bg}`, v["--ink-3"]!, v[bg]!, 4.5);
        }
        need(`${mode} button`, v["--on-m"]!, v["--m"]!, 4.5);
        need(`${mode} button hover`, v["--on-m"]!, v["--m-h"]!, 4.4);
        need(`${mode} link`, v["--m-ink"]!, v["--bg"]!, 4.5);
        need(`${mode} link on soft`, v["--m-ink"]!, v["--m-soft"]!, 4.4);
        need(`${mode} ink on soft`, v["--ink"]!, v["--m-soft"]!, 7);
        need(`${mode} menu`, v["--rail-ink"]!, v["--rail-bg"]!, 4.5);
        need(`${mode} menu quiet`, v["--rail-mute"]!, v["--rail-bg"]!, 4.4);
        need(`${mode} menu accent`, v["--m-on-dark"]!, v["--rail-bg"]!, 4.4);
        need(`${mode} panel`, v["--on-panel"]!, v["--panel"]!, 7);
        need(`${mode} accent on ink`, v["--m-on-ink"]!, v["--ink"]!, 4.4);
      }
      need("dark button on cards", d["--m"]!, bd["--b-card"]!, 2.9);
      need("buyer top bar", bl["--b-on-d3"]!, bl["--b-dark"]!, 4.4);
      need("buyer text", bl["--b-ink"]!, "#FFFFFF", 7);
      need("buyer quiet text", bl["--b-ink3"]!, "#ECECE8", 4.4);
      need("buyer yellow light", bl["--b-on-y"]!, l["--m"]!, 4.4);
      need("buyer yellow dark", bd["--b-on-y"]!, d["--m"]!, 4.4);
      need("buyer quiet text dark", bd["--b-ink3"]!, bd["--b-card"]!, 4.4);
    }
    expect(weak).toEqual([]);
  });

  it("uses the two colours themselves where they belong", () => {
    const { light } = palette({ primary: "#2563EB", secondary: "#0F172A" });
    expect(light).toMatchObject({ "--m": "#2563EB", "--on-m": "#FFFFFF", "--panel": "#0F172A", "--rail-bg": "#0F172A", "--surface": "#FFFFFF", "--bg": "#F4F4F1" });
    expect(markSvg({ primary: "#2563EB", secondary: "#0F172A" })).toContain('fill="#2563EB"');
  });

  it("writes only token names and colours", () => {
    for (const { theme } of PRESETS.slice(1)) {
      expect(themeProblems(theme)).toEqual({});
      expect(themeCss(theme).replace(/html:root(:not\(\[data-theme="dark"\]\)|\[data-theme="dark"\])( \[data-site="buyer"\])?/g, "")).toMatch(/^(\{(--[\w-]+:(#[0-9A-F]{6}|rgba\([\d, .]+\)|var\(--m-h\));?)+\})+$/);
    }
  });

  it("refuses pairs that would break the page", () => {
    expect(themeProblems({ primary: "#FFFFF0", secondary: "#17150F" })).toHaveProperty("primary");
    expect(themeProblems({ primary: "#F2C230", secondary: "#FF8800" })).toHaveProperty("secondary");
    expect(themeProblems({ primary: "#17150F", secondary: "#0B1526" })).toHaveProperty("primary");
  });

  it("reads colours the way people type them", () => {
    expect([normalHex("f2c230"), normalHex(" #fc3 "), normalHex("red"), normalHex("#12345")]).toEqual(["#F2C230", "#FFCC33", null, null]);
  });
});

/** Follows var(--x) to the value it stands for. */
function resolve(key: string, sheet: Record<string, string>): string {
  const v = sheet[key] ?? `missing ${key}`;
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  return m ? resolve(m[1]!, sheet) : v;
}
