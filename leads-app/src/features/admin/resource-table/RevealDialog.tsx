"use client";

import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/useDialog";
import type { Reveal } from "@/lib/admin/action-result";

/** Shows values once (an invite's password and authenticator link), with copy buttons. */
export function RevealDialog({ reveal, onClose }: { reveal: Reveal; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const host = useDialog(panel, onClose);
  if (!host) return null;
  return createPortal(
    <div className="scrim mid">
      <div ref={panel} className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{reveal.title}</h2>
        <p>{reveal.note}</p>
        <dl className="reveal">
          {reveal.lines.map((l) => (
            <div key={l.label}>
              <dt>{l.label}</dt>
              <dd>
                <code>{l.value}</code>
                <Button size="sm" onClick={() => navigator.clipboard?.writeText(l.value)}>
                  Copy
                </Button>
              </dd>
            </div>
          ))}
        </dl>
        <div className="dialog-a">
          <Button variant="ink" onClick={onClose} data-autofocus>
            Done
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
