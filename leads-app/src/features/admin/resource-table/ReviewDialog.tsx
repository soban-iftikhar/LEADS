"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { ActionResult } from "@/lib/admin/action-result";
import type { ResourceConfig, Row } from "@/lib/admin/resource";
import { DetailsDialog } from "./DetailsDialog";

export type Decision = { label: string; /** Needs a reason first; this is the question. */ ask?: string; run: (input: { id: string; note: string }) => Promise<ActionResult<unknown>> };

/** All details of a waiting record, with the decisions on it. The last decision is the main button. */
export function ReviewDialog({ config, row, title, decisions, onClose }: { config: ResourceConfig; row: Row; title: string; decisions: Decision[]; onClose: () => void }) {
  const toast = useToast();
  const [asking, setAsking] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();

  const run = (d: Decision) =>
    start(async () => {
      const r = await d.run({ id: row.id, note: note.trim() });
      if (!r.ok && d.ask) return setProblem(Object.values(r.fieldErrors ?? {})[0] ?? r.error);
      toast(r.ok ? r.message : r.error);
      if (r.ok) onClose();
    });

  return (
    <DetailsDialog
      config={config}
      row={row}
      title={title}
      onClose={onClose}
      footer={
        asking ? (
          <>
            <Button onClick={() => setAsking(null)}>Back</Button>
            <Button variant="primary" loading={pending} onClick={() => run(asking)}>
              {asking.label}
            </Button>
          </>
        ) : (
          decisions.map((d, i) => (
            <Button key={d.label} variant={i === decisions.length - 1 ? "primary" : undefined} loading={pending && !d.ask} onClick={() => (d.ask ? setAsking(d) : run(d))}>
              {d.label}
            </Button>
          ))
        )
      }
    >
      {asking && (
        <div className="fld rec-b">
          <label htmlFor="review-note">{asking.ask}</label>
          <textarea id="review-note" className="ta" rows={3} maxLength={300} autoFocus value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={problem ? true : undefined} aria-describedby={problem ? "review-note-e" : undefined} />
          {problem && (
            <div id="review-note-e" className="fmsg" role="alert">
              {problem}
            </div>
          )}
        </div>
      )}
    </DetailsDialog>
  );
}
