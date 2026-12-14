"use client";

import { Icon } from "@/components/ui/Icon";
import { listingRef, phoneE164 } from "../format";
import { useSellerContact } from "./ContactProvider";

/** WhatsApp and Call on a card. The number appears in place of "Call" once the buyer's phone is checked. */
export function CardActions({ id, title }: { id: string; title: string }) {
  const { revealed, busy, contact } = useSellerContact({ id, title, ref: listingRef(id) });
  return (
    <div className="acts">
      <button type="button" className="b-btn y" onClick={() => contact("whatsapp")} disabled={busy !== null} aria-label={`WhatsApp the seller of ${title}`}>
        <Icon name="whatsapp" size={18} strokeWidth={2.2} />
        {busy === "whatsapp" ? "Opening…" : "WhatsApp"}
      </button>
      {revealed ? (
        <a className="b-btn o2" href={`tel:${phoneE164(revealed.phone)}`}>
          {revealed.phoneLocal}
        </a>
      ) : (
        <button type="button" className="b-btn o2" onClick={() => contact("number")} disabled={busy !== null} aria-label={`Call the seller of ${title}`}>
          <Icon name="phone" size={17} strokeWidth={2.2} />
          {busy === "number" ? "Loading…" : "Call"}
        </button>
      )}
    </div>
  );
}
