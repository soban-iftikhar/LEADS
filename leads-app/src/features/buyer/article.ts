import { escapeHtml } from "@/lib/rich-text";

export type Block = { kind: "h2" | "p"; text: string } | { kind: "ul"; items: string[] };

const WORDS_PER_MINUTE = 200;

/** Blog text to blocks: a blank line starts a new one, "## " is a heading, lines with "- " are a list. */
export function articleBlocks(body: string): Block[] {
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .flatMap((b): Block[] => {
      const lines = b.split("\n").map((l) => l.trim());
      if (lines.every((l) => l.startsWith("- "))) return [{ kind: "ul", items: lines.map((l) => l.slice(2).trim()) }];
      if (!lines[0]!.startsWith("## ")) return [{ kind: "p", text: b }];
      const rest = lines.slice(1).join("\n").trim();
      return [{ kind: "h2", text: lines[0]!.slice(3).trim() }, ...(rest ? articleBlocks(rest) : [])];
    });
}

/** An article as HTML. The first ones were written as plain text and are turned into it here. */
export function articleHtml(body: string): string {
  if (/^\s*<(?:p|h2|h3|ul|ol|blockquote)\b/.test(body)) return body;
  return articleBlocks(body)
    .map((b) => (b.kind === "ul" ? `<ul>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>` : `<${b.kind}>${escapeHtml(b.text).replace(/\n/g, "<br>")}</${b.kind}>`))
    .join("");
}

export const readMinutes = (body: string) => Math.max(1, Math.round(body.trim().split(/\s+/).length / WORDS_PER_MINUTE));
