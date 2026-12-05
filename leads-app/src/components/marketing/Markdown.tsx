import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * The small Markdown subset admins write pages in: #/##/### headings, paragraphs, - and 1. lists,
 * **bold**, *italic*, [text](link) and blank-line breaks. Output is React elements only (never
 * HTML strings), so page content can't inject markup or scripts. Links are limited to https,
 * mailto, tel and site paths.
 */

const SAFE_HREF = /^(https:\/\/|mailto:|tel:|\/(?!\/)|#)/i;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) out.push(<strong key={k}>{inline(m[1], k)}</strong>);
    else if (m[2] !== undefined) out.push(<em key={k}>{inline(m[2], k)}</em>);
    else if (SAFE_HREF.test(m[4])) {
      out.push(m[4].startsWith("/") || m[4].startsWith("#") ? <Link key={k} href={m[4]}>{m[3]}</Link> : <a key={k} href={m[4]} rel="noopener noreferrer nofollow" target={m[4].startsWith("https") ? "_blank" : undefined}>{m[3]}</a>);
    } else out.push(m[3]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block = { kind: "h1" | "h2" | "h3" | "p"; text: string } | { kind: "ul" | "ol"; items: string[] };

export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (h) {
      flush();
      blocks.push({ kind: (["h1", "h2", "h3"] as const)[h[1].length - 1], text: h[2] });
    } else if (ul || ol) {
      flush();
      const kind = ul ? "ul" : "ol";
      const prev = blocks[blocks.length - 1];
      const item = (ul ?? ol)![1];
      if (prev && prev.kind === kind) prev.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else para.push(line);
  }
  flush();
  return blocks;
}

export function Markdown({ source }: { source: string }) {
  return (
    <>
      {parseBlocks(source).map((b, i) => {
        const k = `b${i}`;
        if ("items" in b) {
          const List = b.kind;
          return <List key={k}>{b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</List>;
        }
        const Tag = b.kind;
        return <Fragment key={k}><Tag>{inline(b.text, k)}</Tag></Fragment>;
      })}
    </>
  );
}
