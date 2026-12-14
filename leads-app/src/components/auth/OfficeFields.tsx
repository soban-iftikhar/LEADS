"use client";

import { AuthInput, FieldError } from "./parts";

export type OfficeValues = { officeAddress: string; officePhone: string; officeHours: string };
export const EMPTY_OFFICE: OfficeValues = { officeAddress: "", officePhone: "", officeHours: "" };
export type OfficeErrors = Partial<Record<keyof OfficeValues, string>>;

/** Same rules as the server's office schema, so the person hears about it before sending. */
export function checkOffice(v: OfficeValues): OfficeErrors {
  const e: OfficeErrors = {};
  if (v.officeAddress.trim().length < 5) e.officeAddress = "Enter your office address.";
  if (!/^\+?[0-9][0-9 ()-]{6,19}$/.test(v.officePhone.trim())) e.officePhone = "Enter your office phone number.";
  return e;
}

/** Office details of an agency, checked by our team before the account is approved (DR-48). */
export function OfficeFields({ value, errors, onChange }: { value: OfficeValues; errors: OfficeErrors; onChange: (k: keyof OfficeValues, v: string) => void }) {
  const field = (k: keyof OfficeValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field">
      <label htmlFor={`o-${k}`}>{label}</label>
      <AuthInput id={`o-${k}`} {...props} value={value[k]} onChange={(e) => onChange(k, e.target.value)} error={errors[k]} errorId={`o-${k}-e`} />
      {errors[k] && <FieldError id={`o-${k}-e`}>{errors[k]}</FieldError>}
    </div>
  );
  return (
    <>
      <h2 className="sub-h">Your office</h2>
      {field("officeAddress", "Office address", { autoComplete: "street-address", placeholder: "Office 4, Block B, G-13 Markaz", maxLength: 200 })}
      {field("officePhone", "Office phone", { type: "tel", autoComplete: "tel", placeholder: "051 1234567", maxLength: 20 })}
      {field("officeHours", "Office hours (optional)", { placeholder: "Mon–Sat, 10 am – 7 pm", maxLength: 80 })}
    </>
  );
}
