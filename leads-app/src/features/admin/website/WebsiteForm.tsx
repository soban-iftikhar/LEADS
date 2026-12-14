"use client";

import { useState, useTransition, type FormEvent } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { siteUrl } from "@/lib/sites";
import { saveWebsiteAction } from "./actions";
import { NETWORKS, type WebsiteInput } from "./schema";
import "../general/components/general.css";

type Key = keyof WebsiteInput;

const CONTACT: { key: Key; title: string; hint: string }[] = [
  { key: "whatsapp", title: "WhatsApp", hint: "Opens a chat from the Contact page" },
  { key: "phone", title: "Phone", hint: "For calls" },
  { key: "email", title: "Email", hint: "Where buyers can write" },
  { key: "office", title: "Office address", hint: "Shown as plain text" },
  { key: "hours", title: "Office hours", hint: "For example: Mon to Sat, 10 am to 7 pm" },
];

/** Contact details and social links of the buyer site. An empty box is not shown there. */
export function WebsiteForm({ initial, mayEdit }: { initial: WebsiteInput; mayEdit: boolean }) {
  const toast = useToast();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!mayEdit) return;
    start(async () => {
      const r = await saveWebsiteAction(v);
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      toast(r.ok ? r.message : r.error);
    });
  };

  const row = (key: Key, title: string, hint?: string) => (
    <div key={key} className="set">
      <div>
        <b id={`w-${key}`}>{title}</b>
        {hint && <small>{hint}</small>}
        {errors[key] && (
          <span className="fmsg" role="alert">
            <Icon name="alert" size={14} />
            {errors[key]}
          </span>
        )}
      </div>
      <div className={cx("inp", errors[key] && "bad")} style={{ width: "min(360px, 100%)" }}>
        <input aria-labelledby={`w-${key}`} value={v[key]} readOnly={!mayEdit} onChange={(e) => setV((s) => ({ ...s, [key]: e.target.value }))} />
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Contact details"
        sub="Shown on the buyer site. Leave a box empty to hide it."
        actions={
          <>
            <Button href={siteUrl("buyer", "/contact")} size="sm">
              View page
            </Button>
            {mayEdit && (
              <Button variant="primary" onClick={() => submit()} loading={pending}>
                Save changes
              </Button>
            )}
          </>
        }
      />
      <form onSubmit={submit} noValidate>
        <section className="card">
          <div className="ch">
            <h2>Contact</h2>
          </div>
          {CONTACT.map((f) => row(f.key, f.title, f.hint))}
        </section>
        <section className="card">
          <div className="ch">
            <h2>Social links</h2>
          </div>
          {NETWORKS.map((n) => row(n, n))}
        </section>
        <button type="submit" hidden />
      </form>
    </>
  );
}
