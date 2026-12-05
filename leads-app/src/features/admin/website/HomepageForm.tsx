"use client";

import { useState, useTransition } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { Field, Textarea, TextInput } from "@/components/ui/Field";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { DEFAULT_HOMEPAGE, HOME_SECTIONS, type Homepage } from "@/lib/site/content";
import { saveHomepageAction } from "./actions";
import "./website.css";

type Props = { initial: Homepage; canEdit: boolean };

/** Every editable line of the public homepage, grouped as it appears on the page. */
export function HomepageForm({ initial, canEdit }: Props) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [h, setH] = useState<Homepage>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Homepage>(k: K, v: Homepage[K]) => setH((x) => ({ ...x, [k]: v }));
  const ro = !canEdit || pending;

  const save = () =>
    start(async () => {
      const r = await saveHomepageAction(h);
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      toast(r.ok ? r.message : r.error);
    });

  const text = (k: keyof Homepage, label: string, max: number, hint?: string, long = false) => (
    <Field label={label} hint={hint} error={errors[k]}>
      {long ? (
        <Textarea value={h[k] as string} maxLength={max} rows={3} disabled={ro} onChange={(e) => set(k, e.target.value as never)} />
      ) : (
        <TextInput value={h[k] as string} maxLength={max} disabled={ro} onChange={(e) => set(k, e.target.value as never)} />
      )}
    </Field>
  );

  return (
    <div className="wf">
      <PageHeader
        title="Homepage"
        sub="What visitors read on leads.pk. Saved changes are live straight away."
        actions={<Button href="/" external target="_blank" rel="noopener" icon="eye">View site</Button>}
      />

      <section className="card">
        <div className="ch"><h2>Search result</h2><span className="m">How the homepage looks in Google</span></div>
        <div className="cb">
          {text("seoTitle", "Title", 70, "Up to 70 characters")}
          {text("seoDescription", "Description", 170, "Up to 170 characters", true)}
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>Top of the page</h2></div>
        <div className="cb">
          <div className="wf-row">
            {text("heroChip", "Small label above the headline", 40)}
            {text("highlight", "Word drawn in colour", 30, "Must be one word of the headline, e.g. buyers.")}
          </div>
          {text("headline", "Headline", 80)}
          {text("subline", "Line under the headline", 240, undefined, true)}
          <div className="wf-row">
            {text("primaryCta", "Main button", 30)}
            {text("secondaryCta", "Second button", 30)}
          </div>
          <Field label="Three short promises" error={errors.stats}>
            <div className="wf-row">
              {h.stats.map((s, i) => (
                <div key={i} className="wf-item" style={{ gridTemplateColumns: "1fr" }}>
                  <div>
                    <TextInput aria-label={`Promise ${i + 1} title`} value={s.title} maxLength={30} disabled={ro} onChange={(e) => set("stats", h.stats.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                    <TextInput aria-label={`Promise ${i + 1} text`} value={s.text} maxLength={60} disabled={ro} onChange={(e) => set("stats", h.stats.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                  </div>
                </div>
              ))}
            </div>
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>How it works</h2><span className="m">Four steps, in order</span></div>
        <div className="cb">
          {h.steps.map((s, i) => (
            <div key={i} className="wf-row">
              <Field label={`Step ${i + 1}`} error={i === 0 ? errors.steps : undefined}>
                <TextInput value={s.title} maxLength={40} disabled={ro} onChange={(e) => set("steps", h.steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              </Field>
              <Field label="Text">
                <Textarea rows={2} value={s.text} maxLength={200} disabled={ro} onChange={(e) => set("steps", h.steps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              </Field>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>What you get with each lead</h2><span className="m">1 to 6 lines</span></div>
        <div className="cb">
          {h.getList.map((line, i) => (
            <div key={i} className="wf-item">
              <div>
                <TextInput aria-label={`Line ${i + 1}`} value={line} maxLength={80} disabled={ro} onChange={(e) => set("getList", h.getList.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
              <Button variant="ghost" size="sm" icon="trash" disabled={ro || h.getList.length <= 1} onClick={() => set("getList", h.getList.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          {h.getList.length < 6 && <Button size="sm" icon="plus" disabled={ro} onClick={() => set("getList", [...h.getList, ""])}>Add line</Button>}
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>Questions and answers</h2><span className="m">Write {"{cities}"} to show the active cities</span></div>
        <div className="cb">
          {h.faqs.map((f, i) => (
            <div key={i} className="wf-item">
              <div>
                <TextInput aria-label={`Question ${i + 1}`} value={f.q} maxLength={120} disabled={ro} onChange={(e) => set("faqs", h.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                <Textarea aria-label={`Answer ${i + 1}`} rows={3} value={f.a} maxLength={600} disabled={ro} onChange={(e) => set("faqs", h.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
              </div>
              <Button variant="ghost" size="sm" icon="trash" disabled={ro || h.faqs.length <= 1} onClick={() => set("faqs", h.faqs.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          {errors.faqs && <p className="etx">{errors.faqs}</p>}
          {h.faqs.length < 12 && <Button size="sm" icon="plus" disabled={ro} onClick={() => set("faqs", [...h.faqs, { q: "", a: "" }])}>Add question</Button>}
        </div>
      </section>

      <section className="card">
        <div className="ch"><h2>Sections shown</h2><span className="m">Switch a section off to hide it</span></div>
        <div className="cb wf-toggles">
          {HOME_SECTIONS.map((s) => (
            <Switch key={s.key} label={s.label} checked={h.sections[s.key] !== false} disabled={ro} onChange={(on) => set("sections", { ...h.sections, [s.key]: on })} />
          ))}
        </div>
      </section>

      {canEdit && (
        <div className="wf-bar">
          <Button disabled={pending} onClick={() => setH(DEFAULT_HOMEPAGE)}>Reset to launch copy</Button>
          <Button variant="primary" loading={pending} onClick={save}>Save homepage</Button>
        </div>
      )}
    </div>
  );
}
