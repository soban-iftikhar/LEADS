"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { FormHead, FormSection } from "@/features/admin/form-page/FormPage";
import { sectionSchema, type SiteField, type SitePage } from "@/lib/site-content/fields";
import { pagesOf, SITE, SITE_NAME, type PublicSite, type SitePageKey } from "@/lib/site-content/pages";
import { siteOrigin, siteUrl } from "@/lib/sites";
import { saveWebsiteAction } from "./actions";
import { SiteFieldInput } from "./SiteFieldInput";
import "./website.css";

/** The pages of one site: the other site's are never loaded here. */
type Values = Partial<Record<SitePageKey, Record<string, Record<string, unknown>>>>;
type Spot = { page: SitePageKey; section: string };

const pageOf = (key: SitePageKey): SitePage => SITE[key];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields in order, cut where a field starts a new group. */
function groupsOf(fields: Record<string, SiteField>): { title?: string; items: [string, SiteField][] }[] {
  const out: { title?: string; items: [string, SiteField][] }[] = [];
  for (const [key, f] of Object.entries(fields)) {
    if (f.group || !out.length) out.push({ title: f.group, items: [] });
    out.at(-1)!.items.push([key, f]);
  }
  return out;
}

/**
 * Website > Buyer site or Seller site: a tab per page of that site, a pill per section of the page,
 * and every text of that section. Changes are kept while moving between tabs and saved together.
 */
export function WebsiteForm({ site, initial, start, mayEdit }: { site: PublicSite; initial: Values; start: Spot; mayEdit: boolean }) {
  const toast = useToast();
  const pages = pagesOf(site);
  const [saved, setSaved] = useState(initial);
  const [v, setV] = useState(initial);
  const [at, setAt] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, run] = useTransition();

  const page = pageOf(at.page);
  const section = page.sections[at.section]!;
  const values = v[at.page]![at.section]!;
  const changed = useMemo(() => pagesOf(site).flatMap((p) => Object.keys(SITE[p].sections).flatMap((s) => (same(v[p]?.[s], saved[p]?.[s]) ? [] : [{ page: p, section: s }]))), [site, v, saved]);
  const isChanged = (p: SitePageKey, s?: string) => changed.some((c) => c.page === p && (!s || c.section === s));

  const go = (to: Spot) => {
    setAt(to);
    window.history.replaceState(null, "", `?page=${to.page}&section=${to.section}`);
  };
  const set = (key: string, value: unknown) => {
    setV((all) => ({ ...all, [at.page]: { ...all[at.page], [at.section]: { ...all[at.page]![at.section], [key]: value } } }));
    const path = `${at.page}.${at.section}.${key}`;
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== path && !k.startsWith(`${path}.`))));
  };
  const showErrors = (found: Record<string, string>) => {
    setErrors(found);
    const [p, s] = (Object.keys(found)[0] ?? "").split(".") as [SitePageKey, string];
    if (SITE[p]) go({ page: p, section: s });
  };

  // leaving with unsaved changes asks first
  const unsaved = changed.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!mayEdit || pending || !unsaved) return;
    const found: Record<string, string> = {};
    for (const { page: p, section: s } of changed)
      for (const i of sectionSchema(pageOf(p).sections[s]!).safeParse(v[p]![s]).error?.issues ?? []) found[[p, s, ...i.path].join(".")] ??= i.message;
    if (Object.keys(found).length) {
      toast("Please check the highlighted fields.");
      return showErrors(found);
    }
    const sent = v;
    run(async () => {
      const r = await saveWebsiteAction({ changes: changed.map((c) => ({ ...c, values: sent[c.page]![c.section]! })) });
      toast(r.ok ? r.message : r.error);
      if (r.ok) setSaved(sent);
      else if (r.fieldErrors) showErrors(r.fieldErrors);
    });
  };

  const isOriginal = Object.entries(section.fields).every(([k, f]) => same(values[k], f.value));
  const isOffice = at.page === "home" && at.section === "header";
  const prefix = `${at.page}.${at.section}.`;
  const errorsHere = Object.fromEntries(Object.entries(errors).flatMap(([k, m]) => (k.startsWith(prefix) ? [[k.slice(prefix.length), m]] : [])));

  return (
    <>
      <FormHead
        title={SITE_NAME[site]}
        sub={`${new URL(siteOrigin(site)).host} · ${site === "buyer" ? "what buyers see" : "what sellers see"}`}
        actions={
          <Button href={siteUrl(page.site, page.path)} target="_blank" rel="noopener noreferrer" external size="sm" icon="eye">
            View page
          </Button>
        }
      />
      {pages.length > 1 && (
        <nav className="tabs ws-p" aria-label="Pages">
          {pages.map((k) => (
            <button key={k} type="button" className={cx(k === at.page && "on")} aria-current={k === at.page ? "true" : undefined} onClick={() => go({ page: k, section: Object.keys(SITE[k].sections)[0]! })}>
              <Icon name={SITE[k].icon} size={16} />
              {SITE[k].label}
              {isChanged(k) && <i className="ws-dot" title="Not saved yet" />}
            </button>
          ))}
        </nav>
      )}

      <form className="card fp ws" noValidate onSubmit={submit}>
        <nav className="ws-s" aria-label={`Sections of ${page.label}`}>
          {Object.entries(page.sections).map(([k, s]) => (
            <button key={k} type="button" className={cx(k === at.section && "on")} aria-current={k === at.section ? "true" : undefined} onClick={() => go({ page: at.page, section: k })}>
              {s.label}
              {isChanged(at.page, k) && <i className="ws-dot" title="Not saved yet" />}
            </button>
          ))}
        </nav>

        <fieldset key={`${at.page}.${at.section}`} disabled={!mayEdit} className="ws-f">
          <div className="ws-t">
            <div>
              <h2>{section.title}</h2>
              <p>{section.sub}</p>
            </div>
            {mayEdit && !isOriginal && !isOffice && (
              <Button size="sm" variant="ghost" icon="refresh" onClick={() => Object.entries(section.fields).forEach(([k, f]) => set(k, f.value))}>
                Back to original
              </Button>
            )}
          </div>
          {groupsOf(section.fields).map((g, i) => {
            const body = g.items.map(([k, f]) => <SiteFieldInput key={k} name={k} field={f} value={values[k]} errors={errorsHere} disabled={!mayEdit} onChange={(x) => set(k, x)} />);
            return g.title ? (
              <FormSection key={i} cols={3} title={g.title}>
                {body}
              </FormSection>
            ) : (
              <div key={i} className="fp-g three">
                {body}
              </div>
            );
          })}
        </fieldset>

        {mayEdit && (
          <div className="fp-f">
            <Button
              disabled={!unsaved || pending}
              onClick={() => {
                setV(saved);
                setErrors({});
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={pending} disabled={!unsaved}>
              Save Changes
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
