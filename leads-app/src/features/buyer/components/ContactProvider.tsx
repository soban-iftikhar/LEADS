"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { buyerContact } from "@/lib/api";
import { phoneE164 } from "../format";
import type { ContactKind, ContactReveal } from "../types";
import { useBuyer } from "./BuyerProvider";
import { VisitDialog } from "./VisitDialog";

/**
 * Asks the server for a seller's number after the phone check, then opens WhatsApp, an email or
 * shows the number. Used by the property page and by every card.
 */
export function useSellerContact(listing: ContactListing) {
  const { need, fail, toast } = useBuyer();
  const [revealed, setRevealed] = useState<ContactReveal | null>(null);
  const [busy, setBusy] = useState<ContactKind | null>(null);
  const { id, title, ref } = listing;

  const contact = useCallback(
    (kind: ContactKind) => {
      const run = async () => {
        setBusy(kind);
        try {
          const r = await buyerContact(id, kind);
          setRevealed(r);
          if (kind === "whatsapp" && !window.open(r.whatsapp, "_blank")) window.location.assign(r.whatsapp);
          if (kind === "email") {
            if (r.email) window.location.assign(`mailto:${r.email}?subject=${encodeURIComponent(`${title} (${ref})`)}`);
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
    [id, title, ref, need, fail, toast],
  );
  return { revealed, busy, contact };
}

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

export function useContact(): Ctx {
  const ctx = useContext(ContactCtx);
  if (!ctx) throw new Error("useContact must be used inside <ContactProvider>");
  return ctx;
}

/**
 * Contact state of one property, shared by the sidebar and the mobile bar. The seller's number is
 * never in the page: it comes from the server after the buyer's verified phone is checked.
 */
export function ContactProvider({ listing, live, days, slots, children }: { listing: ContactListing; live: boolean; days: string[]; slots: readonly string[]; children: ReactNode }) {
  const { need, toast } = useBuyer();
  const { revealed, busy, contact } = useSellerContact(listing);
  const [visiting, setVisiting] = useState(false);
  const [requested, setRequested] = useState(false);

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

/** Contact card buttons: WhatsApp and the number, then a visit and email. */
export function ContactButtons() {
  const { live, revealed, busy, requested, contact, bookVisit } = useContact();
  if (!live) return <p className="b-muted">This property is not on sale right now, so the seller can&apos;t be contacted.</p>;
  return (
    <div className="b-cbtns">
      <button type="button" className="b-btn y lg" onClick={() => contact("whatsapp")} disabled={busy !== null}>
        <Icon name="whatsapp" size={19} strokeWidth={2.2} />
        {busy === "whatsapp" ? "Opening…" : "WhatsApp"}
      </button>
      {revealed ? (
        <a className="b-btn k lg" href={`tel:${phoneE164(revealed.phone)}`}>
          <Icon name="phone" size={18} strokeWidth={2.2} />
          {revealed.phoneLocal}
        </a>
      ) : (
        <button type="button" className="b-btn k lg" onClick={() => contact("number")} disabled={busy !== null}>
          <Icon name="phone" size={18} strokeWidth={2.2} />
          {busy === "number" ? "Loading…" : "Show number"}
        </button>
      )}
      <button type="button" className="b-btn o2 lg full" onClick={bookVisit} disabled={requested}>
        <Icon name={requested ? "check" : "cal"} size={18} strokeWidth={2.2} />
        {requested ? "Visit requested" : "Schedule a visit"}
      </button>
      <button type="button" className="b-btn q sm full" onClick={() => contact("email")} disabled={busy !== null}>
        <Icon name="mail" size={16} strokeWidth={2.2} />
        Email the seller
      </button>
    </div>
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
