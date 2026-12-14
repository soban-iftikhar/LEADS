"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { approveUserAction, rejectUserAction, userDetailsAction } from "./actions";
import { useLoaded } from "@/lib/hooks/useLoaded";

type Props = { id: string; name: string; mayApprove: boolean; onClose: () => void };

/** An account's details. For one that is waiting, this is also where it is approved or rejected. */
export function UserDialog({ id, name, mayApprove, onClose }: Props) {
  const toast = useToast();
  const { data, error } = useLoaded(() => userDetailsAction({ id }));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  const decide = mayApprove && data?.status === "PENDING_APPROVAL";

  const approve = () =>
    start(async () => {
      const r = await approveUserAction({ id });
      toast(r.ok ? r.message : r.error);
      if (r.ok) onClose();
    });

  const reject = () =>
    start(async () => {
      const r = await rejectUserAction({ id, reason });
      if (!r.ok) return setProblem(r.fieldErrors?.reason ?? r.error);
      toast(r.message);
      onClose();
    });

  const footer = !decide ? (
    <Button onClick={onClose}>Close</Button>
  ) : rejecting ? (
    <>
      <Button onClick={() => setRejecting(false)}>Back</Button>
      <Button variant="primary" onClick={reject} loading={pending}>
        Reject account
      </Button>
    </>
  ) : (
    <>
      <Button onClick={() => setRejecting(true)}>Reject</Button>
      <Button variant="primary" onClick={approve} loading={pending}>
        Approve
      </Button>
    </>
  );

  return (
    <Modal title={name} onClose={onClose} footer={footer}>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p className="u-wait">Loading…</p>}
      {data && !rejecting && (
        <>
          <dl className="u-facts">
            {data.lines.map((l) => (
              <div key={l.label}>
                <dt>{l.label}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
          {data.reason && <p className="u-note">Disabled because: {data.reason}</p>}
        </>
      )}
      {data && rejecting && (
        <div className="fld">
          <label htmlFor="u-reason">Why are you rejecting this account?</label>
          <textarea id="u-reason" className="ta" rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={problem ? true : undefined} aria-describedby="u-reason-h" />
          <div id="u-reason-h" className={problem ? "fmsg" : "fhint"} role={problem ? "alert" : undefined}>
            {problem || "Only staff see this. They can't log in until you enable the account again."}
          </div>
        </div>
      )}
    </Modal>
  );
}
