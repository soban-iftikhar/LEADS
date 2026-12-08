"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import { formatRelative } from "@/lib/format";
import { markFixedAction } from "../actions";

type Props = { id: string; message: string; where: string; stack: string | null; count: number; status: "OPEN" | "FIXED"; lastSeenAt: string };

/** One grouped browser error; click to see the stack and mark it fixed. */
export function ErrorGroup(e: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const fix = () =>
    start(async () => {
      const r = await markFixedAction({ id: e.id });
      toast(r.ok ? r.message : r.error);
      if (r.ok) setOpen(false);
    });
  return (
    <div className="err">
      <button type="button" className="erh" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span style={{ minWidth: 0 }}>
          <b>{e.message}</b>
          <small>
            {e.where} · last {formatRelative(e.lastSeenAt)}
          </small>
        </span>
        <span className="num" style={{ textAlign: "right" }}>
          {e.count}×
        </span>
        <span style={{ textAlign: "right" }}>
          <span className={cx("pill", e.status === "OPEN" ? "warn" : "ok")}>
            <i />
            {e.status === "OPEN" ? "Open" : "Fixed"}
          </span>
        </span>
      </button>
      {open && (
        <div className="ed">
          <pre>{e.stack ?? "No stack trace was sent."}</pre>
          <div style={{ display: "flex", gap: 8 }}>
            {e.status === "OPEN" && (
              <Button size="sm" onClick={fix} loading={pending}>
                Mark fixed
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
