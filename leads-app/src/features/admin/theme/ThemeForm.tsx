"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import { Box, FormField, FormHead, FormSection } from "@/features/admin/form-page/FormPage";
import { DEFAULT_THEME, normalHex, PRESETS, themeProblems, type BrandTheme } from "@/lib/brand-theme";
import { saveThemeAction } from "./actions";
import { ThemePreview } from "./ThemePreview";
import "./theme.css";

const FIELDS = [
  { key: "primary", label: "Primary colour", hint: "Buttons, highlights and the logo. Yellow in the original" },
  { key: "secondary", label: "Secondary colour", hint: "Menu, dark bands and text. Black in the original" },
] as const;

const same = (a: BrandTheme, b: BrandTheme) => a.primary === b.primary && a.secondary === b.secondary;

/** Website > Theme: two colours that every site and the panel follow. */
export function ThemeForm({ initial, mayEdit }: { initial: BrandTheme; mayEdit: boolean }) {
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [typed, setTyped] = useState(initial);
  // the last pair that was two real colours: what the preview shows while someone is typing
  const [theme, setTheme] = useState(initial);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [pending, run] = useTransition();

  const change = (next: BrandTheme) => {
    setTyped(next);
    setRefused({});
    const primary = normalHex(next.primary);
    const secondary = normalHex(next.secondary);
    if (primary && secondary) setTheme({ primary, secondary });
  };

  const unread = Object.fromEntries(FIELDS.flatMap(({ key }) => (normalHex(typed[key]) ? [] : [[key, "Write a colour like #F2C230"]])));
  const errors: Record<string, string | undefined> = Object.keys(unread).length ? unread : { ...refused, ...themeProblems(theme) };
  const ready = !Object.values(errors).some(Boolean);
  const changed = !same(theme, saved) || Object.keys(unread).length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!mayEdit || pending || !ready || !changed) return;
    run(async () => {
      const r = await saveThemeAction(theme);
      toast(r.ok ? r.message : r.error);
      if (r.ok) {
        setSaved(theme);
        setTyped(theme);
      } else setRefused(r.fieldErrors ?? {});
    });
  };

  return (
    <>
      <FormHead title="Theme" sub="The colours of the buyer site, the seller site and this panel" />
      <form className="card fp" noValidate onSubmit={submit}>
        <fieldset disabled={!mayEdit} className="th">
          <FormSection
            title="Colours"
            sub="Shades, hovers and text colours follow on their own. White stays white"
            aside={
              mayEdit &&
              !same(theme, DEFAULT_THEME) && (
                <Button size="sm" variant="ghost" icon="refresh" onClick={() => change(DEFAULT_THEME)}>
                  Back to original
                </Button>
              )
            }
          >
            {FIELDS.map(({ key, label, hint }) => (
              <FormField key={key} label={label} required hint={hint} error={errors[key]}>
                {(p) => (
                  <Box bad={!!errors[key]}>
                    <input type="color" className="th-c" aria-label={`Pick the ${label.toLowerCase()}`} value={theme[key].toLowerCase()} onChange={(e) => change({ ...typed, [key]: e.target.value.toUpperCase() })} />
                    <input {...p} className="num" maxLength={7} spellCheck={false} value={typed[key]} onChange={(e) => change({ ...typed, [key]: e.target.value })} />
                  </Box>
                )}
              </FormField>
            ))}
          </FormSection>

          <div className="th-s" role="group" aria-label="Ready themes">
            {PRESETS.map((x) => (
              <button key={x.name} type="button" className={cx(same(x.theme, theme) && "on")} aria-pressed={same(x.theme, theme)} onClick={() => change(x.theme)}>
                <i style={{ background: x.theme.primary }} />
                <i style={{ background: x.theme.secondary }} />
                {x.name}
              </button>
            ))}
          </div>
        </fieldset>

        <FormSection title="Preview" sub="Nothing changes on the sites until you save">
          <div className="wide">
            <ThemePreview theme={theme} />
          </div>
        </FormSection>

        {mayEdit && (
          <div className="fp-f">
            <Button disabled={!changed || pending} onClick={() => change(saved)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={pending} disabled={!changed || !ready}>
              Save Theme
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
