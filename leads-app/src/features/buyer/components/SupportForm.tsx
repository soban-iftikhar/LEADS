"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerSupport } from "@/lib/api";
import { byLabel } from "@/lib/options";

type Kind = "MESSAGE" | "COMPLAINT";

const sorted = (names: readonly string[]) => byLabel(names.map((label) => ({ label }))).map((o) => o.label);

function Field({ id, label, required, children }: { id: string; label: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="b-fld">
      <label htmlFor={id}>
        {label}
        {required && <span className="req">*</span>}
      </label>
      {children}
    </div>
  );
}

/** Contact form (DESIGN_GUIDE 8): a message or a complaint, answered with a reference number. `tabs={false}` is the message form alone, for the home page. */
export function SupportForm({
  complaint = false,
  listingRef = "",
  topics,
  reasons = [],
  tabs = true,
  onTab,
}: {
  complaint?: boolean;
  listingRef?: string;
  topics: readonly string[];
  reasons?: readonly string[];
  tabs?: boolean;
  /** In a dialog the two tabs switch in place instead of changing the page address. */
  onTab?: (complaint: boolean) => void;
}) {
  const kind: Kind = complaint ? "COMPLAINT" : "MESSAGE";
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; kind: Kind } | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    const base = { kind, name: text("name"), phone: text("phone"), topic: text("topic"), body: text("body") };
    setBusy(true);
    setErrors([]);
    try {
      const { ref } = await buyerSupport(complaint ? { ...base, listingRef: text("listingRef"), consent: f.get("consent") === "on" } : { ...base, email: text("email") });
      setDone({ ref, kind });
    } catch (err) {
      const fields = err instanceof ApiError ? Object.values(err.errors ?? {}) : [];
      setErrors(fields.length ? fields : [err instanceof ApiError ? err.message : "Could not send it. Please try again."]);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="b-formcard" role="status">
        <span className="b-ti">
          <Icon name="check" size={20} strokeWidth={2.6} />
        </span>
        <h2 className="b-h22">{done.kind === "COMPLAINT" ? "We have your complaint" : "Message sent"}</h2>
        <p>
          Your reference is <b>{done.ref}</b>. Keep it in case you contact us again.
        </p>
        <p className="b-muted">{done.kind === "COMPLAINT" ? "We check complaints within 48 hours and call you if we need more." : "We will reply on your mobile number or email."}</p>
        <div>
          <button type="button" className="b-btn" onClick={() => setDone(null)}>
            Send another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="b-formcard">
      {tabs && onTab && (
        <div className="b-seg" role="group" aria-label="What do you want to do" style={{ alignSelf: "flex-start" }}>
          <button type="button" aria-pressed={!complaint} onClick={() => onTab(false)}>
            Send a message
          </button>
          <button type="button" aria-pressed={complaint} onClick={() => onTab(true)}>
            File a complaint
          </button>
        </div>
      )}
      {tabs && !onTab && (
        <nav className="b-seg" aria-label="What do you want to do" style={{ alignSelf: "flex-start" }}>
          <Link href="/contact" replace scroll={false} aria-current={!complaint ? "true" : undefined}>
            Send a message
          </Link>
          <Link href="/contact?tab=complaint" replace scroll={false} aria-current={complaint ? "true" : undefined}>
            File a complaint
          </Link>
        </nav>
      )}
      <form key={kind} className="b-form" onSubmit={submit} noValidate>
        <div className="b-fgrid2">
          <Field id="s-name" label="Your name" required>
            <input id="s-name" name="name" className="b-in" autoComplete="name" maxLength={80} required />
          </Field>
          <Field id="s-phone" label="Mobile number" required>
            <input id="s-phone" name="phone" className="b-in" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" maxLength={20} required />
          </Field>
        </div>
        {!complaint && (
          <Field id="s-email" label="Email (optional)">
            <input id="s-email" name="email" type="email" className="b-in" autoComplete="email" maxLength={120} />
          </Field>
        )}
        <div className="b-fgrid2">
          <Field id="s-topic" label={complaint ? "Complaint about" : "Topic"} required>
            <select id="s-topic" name="topic" className="b-in" defaultValue="" required>
              <option value="" disabled>
                Choose one
              </option>
              {sorted(complaint ? reasons : topics).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          {complaint && (
            <Field id="s-ref" label="Listing number (optional)">
              <input id="s-ref" name="listingRef" className="b-in" defaultValue={listingRef} placeholder="LDS-3F2A1" maxLength={20} />
            </Field>
          )}
        </div>
        <Field id="s-body" label={complaint ? "What happened?" : "Message"} required>
          <textarea id="s-body" name="body" className="b-in" maxLength={complaint ? 4000 : 2000} required />
        </Field>
        {complaint && (
          <label className="b-chk">
            <input type="checkbox" name="consent" />
            LEADS may share this with the seller and pause the listing while we check.
          </label>
        )}
        {errors.length > 0 && (
          <div className="b-err" role="alert">
            {errors.map((m) => (
              <div key={m}>{m}</div>
            ))}
          </div>
        )}
        <div>
          <button type="submit" className="b-btn y lg" disabled={busy}>
            {busy ? "Sending…" : complaint ? "File complaint" : "Send message"}
          </button>
        </div>
      </form>
    </div>
  );
}
