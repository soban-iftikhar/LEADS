"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { buyerContact } from "@/lib/api";
import { phoneE164 } from "../format";
import type { ContactKind, ContactReveal } from "../types";
import { useBuyer } from "./BuyerProvider";
import { VisitDialog } from "./VisitDialog";

export type ContactListing = { id: string; title: string; ref: string };

type Ctx = {
  live: boolean;
  revealed: ContactReveal | null;
  busy: ContactKind | null;
  requested: boolean;
  contact: (kind: ContactKind) => void;
  bookVisit: () => void;
};

const ContactCtx = createContext<Ctx | null>(null);

function useContact(): Ctx {
  const ctx = useContext(ContactCtx);
  if (!ctx) throw new Error("useContact must be used inside <ContactProvider>");
  return ctx;
}

/**
 * Contact state of one property, shared by the sidebar and the mobile bar. The seller's number is
 * never in the page: it comes from the server after the buyer's verified phone is checked.
 */
export function ContactProvider({ listing, live, days, slots, children }: { listing: ContactListing; live: boolean; days: string[]; slots: readonly string[]; children: ReactNode }) {
  const { need, fail, toast } = useBuyer();
  const [revealed, setRevealed] = useState<ContactReveal | null>(null);
  const [busy, setBusy] = useState<ContactKind | null>(null);
  const [visiting, setVisiting] = useState(false);
  const [requested, setRequested] = useState(false);

  const contact = useCallback(
    (kind: ContactKind) => {
      const run = async () => {
        setBusy(kind);
        try {
          const r = await buyerContact(listing.id, kind);
          setRevealed(r);
          if (kind === "whatsapp" && !window.open(r.whatsapp, "_blank")) window.location.assign(r.whatsapp);
          if (kind === "email") {
            if (r.email) window.location.assign(`mailto:${r.email}?subject=${encodeURIComponent(`${listing.title} (${listing.ref})`)}`);
            else toast("This seller has no email. Try WhatsApp or a call.");
          }
        } catch (e) {
          fail(e, run);
        } finally {
          setBusy(null);
        }
      };
      need("contact", run);
    },
    [listing, need, fail, toast],
  );
  const bookVisit = useCallback(() => need("visit", () => setVisiting(true)), [need]);

  const value = useMemo(() => ({ live, revealed, busy, requested, contact, bookVisit }), [live, revealed, busy, requested, contact, bookVisit]);
  return (
    <ContactCtx.Provider value={value}>
      {children}
      {visiting && (
        <VisitDialog
          listing={listing}
          days={days}
          slots={slots}
          onClose={() => setVisiting(false)}
          onDone={() => {
            setVisiting(false);
            setRequested(true);
            toast("Visit requested");
          }}
        />
      )}
    </ContactCtx.Provider>
  );
}

/** Sidebar buttons (DESIGN_GUIDE 7.2): Schedule a Visit, then Show number, Email and WhatsApp. */
export function ContactButtons() {
  const { live, revealed, busy, requested, contact, bookVisit } = useContact();
  if (!live) return <p className="b-muted">This property is not on sale right now, so the seller can&apos;t be contacted.</p>;
  return (
    <>
      <button type="button" className="b-btn y lg wide" onClick={bookVisit} disabled={requested}>
        <Icon name={requested ? "check" : "cal"} size={18} strokeWidth={2.2} />
        {requested ? "Visit requested" : "Schedule a Visit"}
      </button>
      <div className="b-sbtns">
        {revealed ? (
          <a className="b-sbtn done" href={`tel:${phoneE164(revealed.phone)}`}>
            <Icon name="phone" size={18} strokeWidth={2.2} />
            {revealed.phoneLocal}
          </a>
        ) : (
          <button type="button" className="b-sbtn" onClick={() => contact("number")} disabled={busy !== null}>
            <Icon name="phone" size={18} strokeWidth={2.2} />
            {busy === "number" ? "Loading…" : "Show number"}
          </button>
        )}
        <button type="button" className="b-sbtn" onClick={() => contact("email")} disabled={busy !== null}>
          <Icon name="mail" size={18} strokeWidth={2.2} />
          Email
        </button>
        <button type="button" className="b-sbtn" onClick={() => contact("whatsapp")} disabled={busy !== null}>
          <Icon name="whatsapp" size={18} strokeWidth={2.2} />
          WhatsApp
        </button>
      </div>
    </>
  );
}

/** Fixed bottom bar on phones (DESIGN_GUIDE 7.6). */
export function ContactBar() {
  const { live, revealed, busy, requested, contact, bookVisit } = useContact();
  if (!live) return null;
  return (
    <div className="b-mbar">
      {revealed ? (
        <a className="b-btn k" style={{ padding: 0, fontSize: 13 }} href={`tel:${phoneE164(revealed.phone)}`}>
          {revealed.phoneLocal}
        </a>
      ) : (
        <button type="button" className="b-btn k" style={{ padding: 0 }} onClick={() => contact("number")} disabled={busy !== null}>
          Show number
        </button>
      )}
      <button type="button" className="b-btn" style={{ padding: 0 }} onClick={() => contact("whatsapp")} disabled={busy !== null}>
        WhatsApp
      </button>
      <button type="button" className="b-btn y" style={{ padding: 0 }} onClick={bookVisit} disabled={requested}>
        {requested ? "Requested" : "Visit"}
      </button>
    </div>
  );
}
