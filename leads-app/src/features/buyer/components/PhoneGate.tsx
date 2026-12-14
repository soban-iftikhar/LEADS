"use client";

import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerOtp, buyerVerify } from "@/lib/api";
import type { GateReason } from "./BuyerProvider";
import { useFocusTrap } from "./useFocusTrap";

const TITLES: Record<GateReason, string> = {
  contact: "Verify your phone to contact sellers",
  save: "Verify your phone to save homes",
  visit: "Verify your phone to book a visit",
  signin: "Sign in with your phone",
};

/** Phone gate (DESIGN_GUIDE 5.12): the phone check in a dialog, over the page the buyer is on. */
export function PhoneGate({ reason, onClose, onDone }: { reason: GateReason; onClose: () => void; onDone: () => void | Promise<void> }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  return (
    <div className="b-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="b-dlg" role="dialog" aria-modal="true" aria-labelledby="gate-title">
        <div className="b-row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
          <h2 id="gate-title">{TITLES[reason]}</h2>
          <button type="button" className="b-ib" onClick={onClose} aria-label="Close">
            <Icon name="x" size={16} strokeWidth={2.4} />
          </button>
        </div>
        <PhoneForm onDone={onDone} />
      </div>
    </div>
  );
}

/** +92 number -> 6-digit WhatsApp code -> signed in. Used by the gate and the sign-in page. */
export function PhoneForm({ onDone }: { onDone: () => void | Promise<void> }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [masked, setMasked] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const cells = useRef<(HTMLInputElement | null)[]>([]);

  const local = phone.replace(/\D/g, "").replace(/^92/, "").replace(/^0/, "");

  async function send() {
    if (!/^3\d{9}$/.test(local)) return setError("Enter a Pakistani mobile number, like 300 1234567.");
    setBusy(true);
    setError("");
    try {
      const r = await buyerOtp(`0${local}`);
      setMasked(r.phoneMasked);
      setStep(2);
      setTimeout(() => cells.current[0]?.focus(), 30);
    } catch (e) {
      setError(e instanceof ApiError ? (e.errors?.phone ?? e.message) : "Could not send the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(code = digits.join("")) {
    if (code.length !== 6) return setError("Enter all 6 digits.");
    setBusy(true);
    setError("");
    try {
      await buyerVerify(`0${local}`, code, name.trim() || undefined);
      await onDone();
    } catch (e) {
      setError(e instanceof ApiError ? (e.errors?.otp ?? e.message) : "That code did not work. Try again.");
      setDigits(Array(6).fill(""));
      cells.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  }

  const put = (i: number, v: string) => {
    const d = v.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[i] = d;
    setDigits(next);
    if (d && i < 5) cells.current[i + 1]?.focus();
    if (d && next.every(Boolean)) void verify(next.join(""));
  };
  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) cells.current[i - 1]?.focus();
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const d = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (d.length < 2) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => d[i] ?? "");
    setDigits(next);
    if (d.length === 6) void verify(d);
    else cells.current[d.length]?.focus();
  };

  return (
    <>
        {step === 1 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="b-form"
          >
            <p>We send a 6-digit code on WhatsApp. You verify once; after that every contact button works.</p>
            <div className="b-fld">
              <label htmlFor="gate-phone">
                Mobile number<span className="req">*</span>
              </label>
              <div className="b-pfx">
                <span>+92</span>
                <input id="gate-phone" data-autofocus inputMode="tel" autoComplete="tel-national" placeholder="300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={14} required aria-required="true" />
              </div>
            </div>
            <div className="b-fld">
              <label htmlFor="gate-name">Your name</label>
              <input id="gate-name" className="b-in" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="So the seller knows who is calling" />
            </div>
            {error && (
              <span className="b-err" role="alert">
                {error}
              </span>
            )}
            <button type="submit" className="b-btn y lg wide" disabled={busy}>
              {busy ? "Sending…" : "Send code"}
            </button>
            <span className="b-muted">Only the seller you contact sees your number. We never sell it.</span>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
            className="b-form"
          >
            <p>
              Enter the code we sent to <b>{masked}</b> on WhatsApp.
            </p>
            <div className="b-otp" role="group" aria-label="6-digit code">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    cells.current[i] = el;
                  }}
                  value={d}
                  inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  maxLength={1}
                  aria-label={`Digit ${i + 1}`}
                  onChange={(e) => put(i, e.target.value)}
                  onKeyDown={(e) => onKey(i, e)}
                  onPaste={onPaste}
                />
              ))}
            </div>
            {error && (
              <span className="b-err" role="alert">
                {error}
              </span>
            )}
            <button type="submit" className="b-btn y lg wide" disabled={busy}>
              {busy ? "Checking…" : "Verify and continue"}
            </button>
            <div className="b-row" style={{ justifyContent: "space-between" }}>
              <button
                type="button"
                className="b-lnk"
                onClick={() => {
                  setStep(1);
                  setDigits(Array(6).fill(""));
                  setError("");
                }}
              >
                Change number
              </button>
              <button type="button" className="b-lnk" onClick={() => void send()} disabled={busy}>
                Send a new code
              </button>
            </div>
          </form>
        )}
    </>
  );
}
