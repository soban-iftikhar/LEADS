"use client";

import { useState, useTransition, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Row } from "@/lib/admin/resource";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { logReplyAction, markSentAction } from "./actions";

type Props = Omit<ComponentProps<typeof ResourceTable>, "review" | "rowAction" | "rowExtras">;

/** The send queue: open WhatsApp with the message filled in, send it, mark it sent; log the reply later. */
export function SendQueueScreen(list: Props) {
  const [replyTo, setReplyTo] = useState<Row | null>(null);
  const mayLog = list.can.run;
  return (
    <>
      <ResourceTable
        {...list}
        rowAction={markSentAction}
        rowExtras={(row) =>
          row.meta?.wa ? (
            <a className="ib sm ghost" href={row.meta.wa} target="_blank" rel="noopener noreferrer" aria-label="Open WhatsApp" title="Open WhatsApp">
              <Icon name="whatsapp" size={17} strokeWidth={1.9} />
            </a>
          ) : row.meta?.reply ? (
            <RowButton icon="chat" label="Log reply" off={!mayLog && "you don't have this permission"} onClick={() => setReplyTo(row)} />
          ) : null
        }
      />
      {replyTo && <LogReplyDialog row={replyTo} onClose={() => setReplyTo(null)} />}
    </>
  );
}

function LogReplyDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  const to = typeof row.cells.to === "string" ? row.cells.to : "them";

  const save = () =>
    start(async () => {
      const r = await logReplyAction({ id: row.id, text });
      if (!r.ok) return setProblem(Object.values(r.fieldErrors ?? {})[0] ?? r.error);
      toast(r.message);
      onClose();
    });

  return (
    <Modal
      title={`Reply from ${to}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Log reply
          </Button>
        </>
      }
    >
      <div className="fld rec-b">
        <label htmlFor="reply-text">Paste what they wrote on WhatsApp</label>
        <textarea id="reply-text" className="ta" rows={4} maxLength={2000} autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-invalid={problem ? true : undefined} aria-describedby={problem ? "reply-text-e" : undefined} />
        {problem && (
          <div id="reply-text-e" className="fmsg" role="alert">
            {problem}
          </div>
        )}
      </div>
    </Modal>
  );
}
