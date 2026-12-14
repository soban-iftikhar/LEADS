import { isOwnImage } from "./media-url";

/**
 * The HTML the blog editor may produce. cleanHtml never passes anything through: it reads the input
 * and writes new markup from the short list below, so scripts, styles and handlers can't survive.
 */

/** Tag -> what it is written as. Anything else is dropped and its text kept. */
const TAGS: Record<string, string> = { p: "p", div: "p", h1: "h2", h2: "h2", h3: "h3", h4: "h3", h5: "h3", h6: "h3", ul: "ul", ol: "ol", li: "li", blockquote: "blockquote", strong: "strong", b: "strong", em: "em", i: "em", u: "u", s: "s", strike: "s", del: "s", a: "a", br: "br", img: "img" };
/** Dropped together with what is inside. */
const HIDDEN = new Set(["script", "style", "template", "iframe", "object", "svg", "math", "head", "title", "noscript", "textarea", "select"]);
const TEXT_BLOCK = new Set(["p", "h2", "h3"]);
const LIST = new Set(["ul", "ol"]);

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9-]{0,20})((?:"[^"]{0,4000}"|'[^']{0,4000}'|[^"'<>]){0,400})>|[^<]+|</g;
const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITY[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : Number.parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (s: string) => escapeHtml(decode(s));

function attribute(raw: string, name: string): string {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"']+))`, "i").exec(raw);
  return decode(m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim();
}

const isLink = (v: string) => /^(?:https?:\/\/|mailto:|tel:|\/(?![/\\])|#)[^\s<>"]+$/i.test(v);

/** Keeps the alignment buttons' effect and nothing else of a style. */
function alignment(raw: string): string {
  const to = /text-align\s*:\s*(center|right)/i.exec(attribute(raw, "style"))?.[1] ?? /^(center|right)$/i.exec(attribute(raw, "align"))?.[1];
  return to ? ` style="text-align:${to.toLowerCase()}"` : "";
}

export function cleanHtml(html: string): string {
  let out = "";
  let hidden = "";
  const open: string[] = [];
  const closeTo = (at: number) => {
    while (open.length > at) out += `</${open.pop()}>`;
  };
  const closeTextBlock = () => {
    const at = open.findIndex((t) => TEXT_BLOCK.has(t));
    if (at >= 0) closeTo(at);
  };
  /** Loose text and pictures get a paragraph around them. */
  const needBlock = () => {
    if (!open.some((t) => TEXT_BLOCK.has(t) || t === "li" || t === "blockquote")) {
      closeTo(0);
      open.push("p");
      out += "<p>";
    }
  };

  for (const [token, slash, rawName, attrs = ""] of html.matchAll(TOKEN)) {
    const name = rawName?.toLowerCase();
    if (hidden) {
      if (slash && name === hidden) hidden = "";
      continue;
    }
    if (!name) {
      if (token.startsWith("<!--") || (!token.trim() && !open.length)) continue;
      needBlock();
      out += text(token);
      continue;
    }
    if (HIDDEN.has(name)) {
      if (!slash) hidden = name;
      continue;
    }
    const tag = TAGS[name];
    if (!tag) continue;
    if (slash) {
      const at = open.lastIndexOf(tag);
      if (at >= 0) closeTo(at);
      continue;
    }
    if (tag === "br" || tag === "img") {
      const src = tag === "img" ? attribute(attrs, "src") : "";
      if (tag === "img" && !isOwnImage(src)) continue;
      needBlock();
      out += tag === "br" ? "<br>" : `<img src="${escapeHtml(src)}" alt="${escapeHtml(attribute(attrs, "alt").slice(0, 200))}" loading="lazy">`;
      continue;
    }
    if (tag === "a") {
      const href = attribute(attrs, "href");
      if (!isLink(href) || open.includes("a")) continue;
      needBlock();
      open.push("a");
      out += `<a href="${escapeHtml(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ""}>`;
      continue;
    }
    if (tag === "li") {
      // only inside a list, and never two at once on the same level
      const list = open.findLastIndex((t) => LIST.has(t));
      if (list < 0) continue;
      closeTo(list + 1);
    } else if (TEXT_BLOCK.has(tag)) {
      closeTextBlock();
      if (open.includes("li")) continue;
    } else if (LIST.has(tag) || tag === "blockquote") {
      closeTextBlock();
    } else needBlock();
    open.push(tag);
    out += `<${tag}${TEXT_BLOCK.has(tag) || tag === "li" || tag === "blockquote" ? alignment(attrs) : ""}>`;
  }
  closeTo(0);
  return out.replace(/<(p|h2|h3|li|blockquote|ul|ol)(?: style="[^"]*")?>(?:\s|<br>)*<\/\1>/g, "");
}

/** Words only, for lengths and reading time. */
export const htmlText = (html: string) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
