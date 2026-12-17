"use client";

import { createContext, useCallback, useContext, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { SupportForm } from "./SupportForm";
import { useFocusTrap } from "./useFocusTrap";

type Ask = { complaint: boolean; listingRef: string };
type Ctx = { open: (ask: Ask) => void };

const SupportContext = createContext<Ctx | null>(null);

/**
 * The contact and complaint forms in a dialog over the page the buyer is on, so writing to us
 * never takes them away from a listing. The Contact page keeps the same forms for direct visits.
 */
export function SupportProvider({ topics, reasons, children }: { topics: readonly string[]; reasons: readonly string[]; children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setAsk(null), []);
  useFocusTrap(box, ask !== null, close);
  const open = useCallback((a: Ask) => setAsk(a), []);
  return (
    <SupportContext.Provider value={{ open }}>
      {children}
      {ask && (
        <div className="b-ov" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div ref={box} className="b-dlg wide" role="dialog" aria-modal="true" aria-labelledby="support-title">
            <div className="b-row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
              <h2 id="support-title">{ask.complaint ? (ask.listingRef ? "Report this property" : "File a complaint") : "Talk to our team"}</h2>
              <button type="button" className="b-ib" onClick={close} aria-label="Close">
                <Icon name="x" size={16} strokeWidth={2.4} />
              </button>
            </div>
            <SupportForm
              complaint={ask.complaint}
              listingRef={ask.listingRef}
              topics={topics}
              reasons={reasons}
              onTab={(complaint) => setAsk({ complaint, listingRef: complaint ? ask.listingRef : "" })}
            />
          </div>
        </div>
      )}
    </SupportContext.Provider>
  );
}

/**
 * A link to the contact page that opens the form in a dialog instead. Without JavaScript, or with
 * a modifier key (new tab), it is a plain link to the page.
 */
export function SupportLink({ complaint = false, listingRef = "", className, children }: { complaint?: boolean; listingRef?: string; className?: string; children: ReactNode }) {
  const ctx = useContext(SupportContext);
  const qs = new URLSearchParams({ ...(complaint ? { tab: "complaint" } : {}), ...(listingRef ? { ref: listingRef } : {}) }).toString();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!ctx || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    ctx.open({ complaint, listingRef });
  };
  return (
    <a href={`/contact${qs ? `?${qs}` : ""}`} className={className} onClick={onClick} aria-haspopup="dialog">
      {children}
    </a>
  );
}
