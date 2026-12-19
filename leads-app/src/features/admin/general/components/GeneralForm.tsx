"use client";

import { useState, useTransition, type FormEvent } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useOnline } from "@/lib/hooks/useOnline";
import type { GeneralSettings } from "@/server/modules/admin/general";
import { saveGeneralAction } from "../actions";
import "./general.css";

type NumKey = "deliveryDays" | "aiThreshold" | "buyerCap" | "keepArchivedDays" | "dailyTarget";

const RULES: { key: NumKey; title: string; hint: string; unit?: string }[] = [
  { key: "deliveryDays", title: "Delivery window", hint: "Missed leads are paid back after this", unit: "days" },
  { key: "aiThreshold", title: "AI must be this sure", hint: "Below this a person checks the reply", unit: "%" },
  { key: "buyerCap", title: "Most properties per buyer", hint: "Per month" },
  { key: "keepArchivedDays", title: "Keep archived items", hint: "Archived records stay in the database and can be restored", unit: "days" },
  { key: "dailyTarget", title: "Lead target", hint: "Leads a day across all cities, for the overview", unit: "a day" },
];

const BANK = [
  { key: "bankName", title: "Bank", hint: "Shown to customers when they pay for a package" },
  { key: "accountTitle", title: "Account title", hint: "The name on the account" },
  { key: "iban", title: "IBAN", hint: "Starts with PK, 24 characters" },
] as const;

export function GeneralForm({ initial }: { initial: GeneralSettings }) {
  const toast = useToast();
  const online = useOnline();
  // number inputs hold text while typing; the server action coerces and validates
  const [v, setV] = useState<Record<string, string | boolean>>(() => ({ channel: initial.channel, quietHours: initial.quietHours, bankName: initial.bank?.bank ?? "", accountTitle: initial.bank?.accountTitle ?? "", iban: initial.bank?.iban ?? "", ...Object.fromEntries(RULES.map((r) => [r.key, String(initial[r.key])])) }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    start(async () => {
      const r = await saveGeneralAction(v);
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      toast(r.ok ? r.message : r.error);
    });
  };

  return (
    <>
      <PageHeader
        title="General"
        sub="Saved in the activity log"
        actions={
          <Button variant="primary" onClick={() => submit()} loading={pending} disabled={!online} title={online ? undefined : "You're offline. Changes are paused until you're back."}>
            Save changes
          </Button>
        }
      />
      <section className="card">
        <div className="ch">
          <h2>WhatsApp sending</h2>
        </div>
        <div className="choice" role="radiogroup" aria-label="Channel">
          {(
            [
              ["WA_API", "Cloud API", "Sends by itself · paid per message"],
              ["WA_LINK", "WhatsApp link", "A person presses send · free"],
            ] as const
          ).map(([value, title, sub]) => (
            <button key={value} type="button" role="radio" aria-checked={v.channel === value} className={cx("chc", v.channel === value && "on")} onClick={() => setV((s) => ({ ...s, channel: value }))}>
              <b>{title}</b>
              <span>{sub}</span>
            </button>
          ))}
        </div>
      </section>
      <form className="card" onSubmit={submit} noValidate>
        <div className="ch">
          <h2>Rules</h2>
        </div>
        {RULES.map((r) => (
          <div key={r.key} className="set">
            <div>
              <b id={`l-${r.key}`}>{r.title}</b>
              <small>{r.hint}</small>
              {errors[r.key] && (
                <span className="fmsg" role="alert">
                  <Icon name="alert" size={14} />
                  {errors[r.key]}
                </span>
              )}
            </div>
            <div className={cx("inp short", errors[r.key] && "bad")}>
              <input aria-labelledby={`l-${r.key}`} inputMode="numeric" value={String(v[r.key])} onChange={(e) => setV((s) => ({ ...s, [r.key]: e.target.value }))} />
              {r.unit && <span className="muted unit">{r.unit}</span>}
            </div>
          </div>
        ))}
        <div className="set">
          <div>
            <b id="l-quiet">Quiet hours</b>
            <small>No messages 10 pm – 9 am</small>
          </div>
          <button type="button" className="sw2" role="switch" aria-checked={v.quietHours === true} aria-labelledby="l-quiet" onClick={() => setV((s) => ({ ...s, quietHours: !s.quietHours }))} />
        </div>
        <button type="submit" hidden />
      </form>
      <form className="card" onSubmit={submit} noValidate>
        <div className="ch">
          <h2>Bank account for payments</h2>
          {!initial.bank && <span className="muted">Not set: customers can&apos;t pay yet</span>}
        </div>
        {BANK.map((r) => (
          <div key={r.key} className="set">
            <div>
              <b id={`l-${r.key}`}>{r.title}</b>
              <small>{r.hint}</small>
              {errors[r.key] && (
                <span className="fmsg" role="alert">
                  <Icon name="alert" size={14} />
                  {errors[r.key]}
                </span>
              )}
            </div>
            <div className={cx("inp", errors[r.key] && "bad")}>
              <input aria-labelledby={`l-${r.key}`} maxLength={80} value={String(v[r.key])} onChange={(e) => setV((s) => ({ ...s, [r.key]: e.target.value }))} />
            </div>
          </div>
        ))}
        <button type="submit" hidden />
      </form>
    </>
  );
}
