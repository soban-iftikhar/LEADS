"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { StatusMove } from "@/lib/admin/resource";
import { moveRecord } from "./actions";

/** Says what a status change does, and asks for the reason when one is needed. */
export function MoveDialog({ resource, id, move, onClose }: { resource: string; id: string; move: StatusMove; onClose: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await moveRecord({ resource, id, to: move.value, note });
      if (!r.ok && r.fieldErrors?.note) return setProblem(r.fieldErrors.note);
      toast(r.ok ? r.message : r.error);
      onClose();
    });

  return (
    <Modal
      title={`Set to ${move.label}?`}
      onClose={pending ? () => {} : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      {move.text && (
        <p className="muted" style={{ margin: 0 }}>
          {move.text}
        </p>
      )}
      {move.ask && (
        <div className="fld" style={{ marginTop: move.text ? 16 : 0 }}>
          <label htmlFor="move-note">{move.ask}</label>
          <textarea id="move-note" className="ta" rows={3} maxLength={300} autoFocus value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={problem ? true : undefined} aria-describedby={problem ? "move-note-e" : undefined} />
          {problem && (
            <div id="move-note-e" className="fmsg" role="alert">
              {problem}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
