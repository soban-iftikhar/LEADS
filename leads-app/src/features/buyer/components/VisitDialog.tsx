"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerVisit } from "@/lib/api";
import { slotText } from "../format";
import type { ContactListing } from "./ContactProvider";
import { useFocusTrap } from "./useFocusTrap";

const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/** Book a visit (DESIGN_GUIDE 5.13): one of the next 7 days, a time, an optional note. */
export function VisitDialog({ listing, days, slots, onClose, onDone }: { listing: ContactListing; days: string[]; slots: readonly string[]; onClose: () => void; onDone: () => void }) {
  const box = useRef<HTMLFormElement>(null);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useFocusTrap(box, true, onClose);

  async function submit() {
    if (!day) return setError("Pick a day.");
    if (!slot) return setError("Pick a time.");
    setBusy(true);
    setError("");
    try {
      await buyerVisit({ listingId: listing.id, day, slot, note: note.trim() || undefined });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not send the request. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="b-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        ref={box}
        className="b-dlg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-title"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="b-row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
          <h2 id="visit-title">Book a visit</h2>
          <button type="button" className="b-ib" onClick={onClose} aria-label="Close">
            <Icon name="x" size={16} strokeWidth={2.4} />
          </button>
        </div>
        <p>
          {listing.title} · {listing.ref}
        </p>
        <div className="b-fld" role="group" aria-label="Day">
          <span className="lbl">Day</span>
          <div className="b-days">
            {days.map((d) => {
              const at = new Date(`${d}T00:00:00Z`);
              return (
                <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)}>
                  {weekday.format(at)}
                  <b>{dayMonth.format(at)}</b>
                </button>
              );
            })}
          </div>
        </div>
        <div className="b-fld" role="group" aria-label="Time">
          <span className="lbl">Time</span>
          <div className="b-chips">
            {slots.map((s) => (
              <button key={s} type="button" className="b-chip" aria-pressed={slot === s} onClick={() => setSlot(s)}>
                {slotText(s)}
              </button>
            ))}
          </div>
        </div>
        <div className="b-fld">
          <label htmlFor="visit-note">Note for the seller (optional)</label>
          <textarea id="visit-note" className="b-in" style={{ minHeight: 84 }} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <span className="b-err" role="alert">
            {error}
          </span>
        )}
        <button type="submit" className="b-btn y lg wide" disabled={busy}>
          {busy ? "Sending…" : "Request visit"}
        </button>
      </form>
    </div>
  );
}
