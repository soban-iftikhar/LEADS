"use client";

import { useState, useTransition } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { Field, TextInput } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import type { Branding, Contact } from "@/lib/site/content";
import { saveBrandingAction } from "./actions";
import "./website.css";

type Props = { branding: Branding; contact: Contact; canEdit: boolean };

const SOCIAL: { key: keyof Contact; label: string }[] = [
  { key: "facebook", label: "Facebook" },
  { key: "instagram", label: "Instagram" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "youtube", label: "YouTube" },
  { key: "x", label: "X (Twitter)" },
];

/** Site name, logo, footer line, contact details and social links. */
export function BrandingForm({ branding, contact, canEdit }: Props) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [b, setB] = useState(branding);
  const [c, setC] = useState(contact);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ro = !canEdit || pending;

  const save = () =>
    start(async () => {
      const r = await saveBrandingAction({ branding: b, contact: c });
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      toast(r.ok ? r.message : r.error);
    });

  const bInput = (k: keyof Branding, label: string, max: number, hint?: string) => (
    <Field label={label} hint={hint}>
      <TextInput value={b[k]} maxLength={max} disabled={ro} onChange={(e) => setB({ ...b, [k]: e.target.value })} />
    </Field>
  );
  const cInput = (k: keyof Contact, label: string, max: number, type = "text", hint?: string) => (
    <Field label={label} hint={hint}>
      <TextInput type={type} value={c[k]} maxLength={max} disabled={ro} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
    </Field>
  );

  return (
    <div className="wf">
      <PageHeader title="Branding & contact" sub="Shown in the site header, footer and search results. Saved changes are live straight away." />
      {(errors.branding || errors.contact) && <p className="etx">Some values aren&apos;t valid: check links start with https:// and the email is complete.</p>}

      <section className="card">
        <div className="ch"><h2>Brand</h2></div>
        <div className="cb">
          <div className="wf-row">
            {bInput("siteName", "Site name", 40)}
            {bInput("tagline", "Tagline", 120, "Under the logo in the footer")}
          </div>
          {bInput("logoUrl", "Logo image link", 400, "Optional. https:// link to a PNG or SVG; the built-in logo is used if empty")}
          {bInput("copyright", "Footer line", 120)}
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>Contact</h2><span className="m">Leave a field empty to hide it</span></div>
        <div className="cb">
          <div className="wf-row">
            {cInput("email", "Email", 120, "email")}
            {cInput("phone", "Phone", 30, "tel")}
            {cInput("whatsapp", "WhatsApp number", 30, "tel", "With country code, e.g. +92 300 1234567")}
          </div>
          <div className="wf-row">
            {cInput("address", "Address", 200)}
            {cInput("hours", "Hours", 80, "text", "e.g. Mon–Sat, 10am–7pm")}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>Social links</h2><span className="m">Full links, starting with https://</span></div>
        <div className="cb wf-row">{SOCIAL.map((s) => <div key={s.key}>{cInput(s.key, s.label, 400, "url")}</div>)}</div>
      </section>

      {canEdit && (
        <div className="wf-bar">
          <Button variant="primary" loading={pending} onClick={save}>Save branding & contact</Button>
        </div>
      )}
    </div>
  );
}
