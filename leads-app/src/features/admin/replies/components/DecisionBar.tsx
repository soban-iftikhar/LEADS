"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import { useOnline } from "@/lib/hooks/useOnline";
import { decideReplyAction, undoReplyAction } from "../actions";
import { meaningFromGuess, optionsFor } from "../meanings";

type Props = { messageId: string; guess: string; confidence: number | null; /** A seller we invited, not a buyer in a campaign. */ seller?: boolean };

/** What the reply means (radiogroup); the button text follows the choice. */
export function DecisionBar({ messageId, guess, confidence, seller = false }: Props) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const options = optionsFor(seller);
  const [choice, setChoice] = useState(meaningFromGuess(guess, seller));
  const [pending, start] = useTransition();
  const current = options.find((o) => o.value === choice) ?? options[0];

  const save = () =>
    start(async () => {
      const r = await decideReplyAction({ messageId, meaning: choice });
      if (!r.ok) return toast(r.error);
      router.replace("/admin/outreach/replies", { scroll: false });
      // a listing made from a seller's ad has no undo here: it is decided in Review
      toast(
        r.message,
        r.undo
          ? {
              undo: () =>
                start(async () => {
                  const u = await undoReplyAction({ messageId });
                  toast(u.ok ? u.message : u.error);
                  if (u.ok) router.replace(`/admin/outreach/replies?r=${messageId}`, { scroll: false });
                }),
            }
          : undefined,
      );
    });

  return (
    <div className="decide">
      <span className="muted" style={{ fontSize: 13.5 }}>
        AI guess: <b style={{ color: "var(--ink)" }}>{guess}</b>
        {confidence !== null && ` · ${Math.round(confidence * 100)}% sure`}
      </span>
      <div className="opts" role="radiogroup" aria-label="What the reply means">
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === choice} className={cx("opt", o.value === choice && "on")} onClick={() => setChoice(o.value)}>
            <span className="dt" />
            {o.label}
          </button>
        ))}
      </div>
      <div>
        <Button variant="primary" onClick={save} loading={pending} disabled={!online} title={online ? undefined : "You're offline. Changes are paused until you're back."}>
          {current.action}
        </Button>
      </div>
    </div>
  );
}
