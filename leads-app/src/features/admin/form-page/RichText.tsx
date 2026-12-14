"use client";

import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { isSiteLink } from "@/lib/media-url";
import { cleanHtml, escapeHtml } from "@/lib/rich-text";
import { IMAGE_TYPES, useImageUpload } from "./ImagePicker";

type Tool = { label: string; cmd: string; arg?: string; icon?: IconName; text?: string };
const GROUPS: Tool[][] = [
  [
    { label: "Undo", cmd: "undo", icon: "undo" },
    { label: "Redo", cmd: "redo", icon: "redo" },
  ],
  [
    { label: "Bold", cmd: "bold", text: "B" },
    { label: "Italic", cmd: "italic", text: "I" },
    { label: "Underline", cmd: "underline", text: "U" },
    { label: "Strikethrough", cmd: "strikeThrough", text: "S" },
  ],
  [
    { label: "Large heading", cmd: "formatBlock", arg: "h2", text: "H2" },
    { label: "Small heading", cmd: "formatBlock", arg: "h3", text: "H3" },
    { label: "Bullet list", cmd: "insertUnorderedList", icon: "list" },
    { label: "Numbered list", cmd: "insertOrderedList", icon: "numbers" },
    { label: "Quote", cmd: "formatBlock", arg: "blockquote", icon: "quote" },
  ],
  [
    { label: "Align left", cmd: "justifyLeft", icon: "left" },
    { label: "Align center", cmd: "justifyCenter", icon: "center" },
    { label: "Align right", cmd: "justifyRight", icon: "right" },
  ],
];
const keyOf = (t: Tool) => t.arg ?? t.cmd;

type Props = { id: string; value: string; invalid?: boolean; describedBy?: string; onChange: (html: string) => void };

/**
 * The blog's text box: the browser's own editing with a toolbar. Whatever it or a paste produces,
 * only the tags in lib/rich-text are kept; the server cleans it again before storing.
 */
export function RichText({ id, value, invalid, describedBy, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const range = useRef<Range | null>(null);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [link, setLink] = useState<string | null>(null);
  // the box owns its text after the first paint: writing it back on every key would move the cursor
  useEffect(() => {
    if (!box.current) return;
    box.current.innerHTML = cleanHtml(value);
    document.execCommand("defaultParagraphSeparator", false, "p");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // which buttons are on where the cursor is; also remembers the spot for links and pictures
  useEffect(() => {
    const look = () => {
      const sel = document.getSelection();
      if (!sel?.rangeCount || !box.current?.contains(sel.anchorNode)) return;
      range.current = sel.getRangeAt(0).cloneRange();
      const block = document.queryCommandValue("formatBlock").toLowerCase();
      setOn(new Set(GROUPS.flat().filter((t) => (t.arg ? block === t.arg : t.cmd !== "undo" && t.cmd !== "redo" && document.queryCommandState(t.cmd))).map(keyOf)));
    };
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  const restore = () => {
    box.current?.focus();
    const sel = document.getSelection();
    if (range.current && sel) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
  };
  const read = () => box.current && onChange(box.current.innerHTML);
  const run = (cmd: string, arg?: string) => {
    document.execCommand(cmd, false, arg);
    read();
  };
  const { busy, upload } = useImageUpload((url, file) => {
    restore();
    run("insertHTML", `<img src="${escapeHtml(url)}" alt="${escapeHtml(file.name.replace(/\.\w+$/, "").replace(/[-_]+/g, " "))}">`);
  });
  const press = (t: Tool) => {
    box.current?.focus();
    // a heading or quote button pressed again goes back to normal text
    run(t.cmd, t.arg && (on.has(t.arg) ? "p" : t.arg));
  };
  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    if (html) run("insertHTML", cleanHtml(html));
    else run("insertText", e.clipboardData.getData("text/plain"));
  };
  const goodLink = link !== null && isSiteLink(link.trim());
  const addLink = () => {
    if (link === null || !goodLink) return;
    const href = link.trim();
    restore();
    if (document.getSelection()?.isCollapsed) run("insertHTML", `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>`);
    else run("createLink", href);
    setLink(null);
  };

  return (
    <div className={cx("rt", invalid && "bad")}>
      <div className="rt-b" role="toolbar" aria-label="Text tools" onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}>
        {GROUPS.map((g) => (
          <span key={keyOf(g[0]!)} className="rt-g">
            {g.map((t) => (
              <button key={keyOf(t)} type="button" title={t.label} aria-label={t.label} aria-pressed={on.has(keyOf(t))} className={cx(on.has(keyOf(t)) && "on", t.text && `tx ${t.text}`)} onClick={() => press(t)}>
                {t.icon ? <Icon name={t.icon} size={17} /> : t.text}
              </button>
            ))}
          </span>
        ))}
        <span className="rt-g">
          <button type="button" title="Link" aria-label="Link" aria-expanded={link !== null} className={cx(link !== null && "on")} onClick={() => setLink(link === null ? "" : null)}>
            <Icon name="link" size={17} />
          </button>
          <label title="Image" className={cx(busy && "on")}>
            <Icon name="img" size={17} label={busy ? "Uploading the image" : "Image"} />
            <input
              type="file"
              className="sr-only"
              accept={IMAGE_TYPES}
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </span>
      </div>
      {link !== null && (
        <div className="rt-l">
          <div className="inp">
            <input autoFocus aria-label="Link address" placeholder="https://… or /blog" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLink())} />
          </div>
          <button type="button" className="btn sm" disabled={!goodLink} onClick={addLink}>
            Add link
          </button>
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => {
              restore();
              run("unlink");
              setLink(null);
            }}
          >
            Remove link
          </button>
        </div>
      )}
      <div ref={box} id={id} className="rt-t" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Blog content" aria-invalid={invalid || undefined} aria-describedby={describedBy} onInput={read} onPaste={paste} />
    </div>
  );
}
