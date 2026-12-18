"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import { RevealDialog } from "@/features/admin/resource-table/RevealDialog";
import type { ActionResult, Reveal } from "@/lib/admin/action-result";
import type { Field, Option, ResourceConfig } from "@/lib/admin/resource";
import { parseSortableNumber } from "@/lib/format";
import { useOnline } from "@/lib/hooks/useOnline";
import { byLabel } from "@/lib/options";
import { Box, FormField, FormHead, FormSection } from "./FormPage";
import "@/features/admin/resource-table/resource-table.css";

export type SaveAction = (input: Record<string, string>) => Promise<ActionResult<unknown>>;

type Props = {
  config: ResourceConfig;
  /** null when adding. */
  id: string | null;
  /** The record as it is now; empty when adding. */
  initial: Record<string, string>;
  /** Choices loaded from the database, by field key. */
  options: Record<string, Option[]>;
  save: SaveAction;
  /** The list this form belongs to. */
  back: string;
};

const OFFLINE = "You're offline. Changes are paused until you're back.";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A short fixed list starts on its first choice; one loaded from the database has to be picked. */
const blank = (fields: Field[], options: Record<string, Option[]>) =>
  Object.fromEntries(fields.map((f) => [f.key, f.default ?? (f.kind === "select" && !options[f.key] && !f.placeholder ? (f.options?.[0]?.value ?? "") : "")]));

/** Fields in the parts of the form: a field with `section` starts a new part. */
function sectionsOf(fields: Field[], noun: string): { title: string; fields: Field[] }[] {
  const out: { title: string; fields: Field[] }[] = [];
  for (const f of fields) {
    if (f.section || !out.length) out.push({ title: f.section ?? `${cap(noun)} details`, fields: [] });
    out[out.length - 1]!.fields.push(f);
  }
  return out.filter((s) => s.fields.length);
}

/** "required", "too small" and "expected …" from zod read better as "<label> is needed". */
const plain = (field: Field | undefined, message: string) => (/required|too small|expected/i.test(message) ? `${field?.label ?? "This"} is needed` : message);

/**
 * Add and edit of every admin list, as a page of its own: the config's fields in parts, two to a
 * row. The server checks the same rules again with the list's zod schema.
 */
export function ResourceForm({ config, id, initial, options, save, back }: Props) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const all = (config.fields ?? []).filter((f) => !(id ? f.createOnly : f.editOnly));
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...blank(all, options), ...initial }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [pending, start] = useTransition();
  const shown = all.filter((f) => !f.when || f.when.in.includes(values[f.when.key] ?? ""));
  const title = id ? `Edit ${config.noun}` : (config.addLabel ?? `Add ${config.noun}`);
  const sub = id ? `Change this ${config.noun} and save` : (config.formSub ?? `Fill in the details of the new ${config.noun}`);

  const set = (key: string, v: string) => {
    setValues((s) => ({ ...s, [key]: v }));
    setErrors((s) => ({ ...s, [key]: "" }));
  };
  const showErrors = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() => document.querySelector(".fp .fmsg")?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (!online) return toast(OFFLINE);
    const missing: Record<string, string> = {};
    for (const f of shown) if (f.required && !values[f.key]?.trim()) missing[f.key] = `${f.label} is needed`;
    if (Object.keys(missing).length) return showErrors(missing);
    // only what is on screen is sent; "1,20,000" and "2.5 Cr" are fine in number fields
    const input = Object.fromEntries(
      shown.map((f) => {
        const v = values[f.key]?.trim() ?? "";
        const n = f.kind === "number" && v ? parseSortableNumber(v) : Number.NaN;
        return [f.key, Number.isNaN(n) ? v : String(n)];
      }),
    );
    start(async () => {
      const r = await save(id ? { ...input, id } : input);
      if (!r.ok) {
        toast(r.error);
        return showErrors(Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, m]) => [k, plain(shown.find((f) => f.key === k), m)])));
      }
      toast(r.message);
      if (r.reveal) return setReveal(r.reveal);
      router.push(back);
    });
  };

  return (
    <>
      <FormHead title={title} sub={sub} back={back} />
      <form className="card fp" noValidate onSubmit={submit}>
        {sectionsOf(shown, config.noun).map((s) => (
          <FormSection key={s.title} title={s.title}>
            {s.fields.map((f) => (
              <Control key={f.key} field={f} value={values[f.key] ?? ""} error={errors[f.key]} choices={options[f.key] ?? f.options ?? []} onChange={(v) => set(f.key, v)} />
            ))}
          </FormSection>
        ))}
        {errors.form && (
          <div className="fmsg" role="alert">
            {errors.form}
          </div>
        )}
        <div className="fp-f">
          <Button onClick={() => router.push(back)}>Cancel</Button>
          <Button variant="primary" type="submit" loading={pending} disabled={!online} title={online ? undefined : OFFLINE}>
            {id ? "Save changes" : (config.addLabel ?? "Add")}
          </Button>
        </div>
      </form>
      {reveal && (
        <RevealDialog
          reveal={reveal}
          onClose={() => {
            setReveal(null);
            router.push(back);
          }}
        />
      )}
    </>
  );
}

type ControlProps = { field: Field; value: string; error?: string; choices: Option[]; onChange: (v: string) => void };

function Control({ field: f, value, error, choices, onChange }: ControlProps) {
  if (f.kind === "check") {
    return (
      <div className={cx("fld", f.wide && "wide")}>
        <label className="fp-c">
          <input className="cbx" type="checkbox" checked={value === "yes"} onChange={(e) => onChange(e.target.checked ? "yes" : "")} />
          <span>
            {f.label}
            {f.hint && <small>{f.hint}</small>}
          </span>
        </label>
      </div>
    );
  }
  return (
    <FormField label={f.label} required={f.required} hint={f.hint} error={error || undefined} wide={f.wide || f.kind === "textarea"}>
      {(p) =>
        f.kind === "textarea" ? (
          <textarea {...p} className={cx("ta", error && "bad")} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} rows={6} />
        ) : (
          <Box bad={!!error}>
            {f.kind === "select" ? (
              <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
                {(!value || f.placeholder) && <option value="">{f.placeholder ?? "Choose one"}</option>}
                {byLabel(choices).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...p}
                type={f.kind === "email" ? "email" : f.kind === "tel" ? "tel" : f.kind === "date" ? "date" : "text"}
                inputMode={f.kind === "number" ? "decimal" : undefined}
                placeholder={f.placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
              />
            )}
          </Box>
        )
      }
    </FormField>
  );
}
