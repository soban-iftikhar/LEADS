"use client";

import { useRef, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { SIGNUP_TYPES } from "@/lib/signup";
import type { CustomerKind } from "@/types/api";

/** Owner, Agent or Agency: one choice, arrow keys move it. */
export function KindCards({ value, onChange }: { value: CustomerKind; onChange: (k: CustomerKind) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const i = SIGNUP_TYPES.findIndex((t) => t.kind === value);
    const next = SIGNUP_TYPES[(i + by + SIGNUP_TYPES.length) % SIGNUP_TYPES.length]!;
    onChange(next.kind);
    group.current?.querySelector<HTMLButtonElement>(`[data-kind="${next.slug}"]`)?.focus();
  };
  return (
    <div className="kinds" role="radiogroup" aria-label="Account type" ref={group} onKeyDown={onKey}>
      {SIGNUP_TYPES.map((t) => (
        <button key={t.kind} type="button" role="radio" data-kind={t.slug} aria-checked={value === t.kind} tabIndex={value === t.kind ? 0 : -1} onClick={() => onChange(t.kind)}>
          <Icon name={t.icon} size={22} />
          <span>
            <b>{t.title}</b>
            <small>{t.text}</small>
          </span>
          <i aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
