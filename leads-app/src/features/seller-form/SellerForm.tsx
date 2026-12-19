"use client";

import { useRef, useState, type FormEvent } from "react";
import { AuthInput, Banner, FieldError, shake, Spinner } from "@/components/auth/parts";
import { Icon } from "@/components/ui/Icon";
import { ApiError, sendSellerForm } from "@/lib/api";
import { formatPkr, parseSortableNumber } from "@/lib/format";
import { SIZE_UNIT } from "@/lib/labels";
import { PROPERTY_TYPES } from "@/lib/property-types";
import { siteUrl } from "@/lib/sites";
import { FormMessage } from "./FormMessage";
import { fieldsFor, splitFields, type FormField } from "./fields";
import "./seller-form.css";

type Props = {
  token: string;
  /** Their ad's title, so they know which property we mean. */
  title: string;
  initial: Record<string, string>;
  cities: { id: string; name: string }[];
  areas: { id: string; name: string; regionId: string }[];
};

const GROUPS = [
  { label: "Homes", group: "residential" },
  { label: "Plots and land", group: "land" },
  { label: "Commercial", group: "commercial" },
] as const;
const POSITION = [
  { key: "isCorner", label: "Corner" },
  { key: "isParkFacing", label: "Park facing" },
  { key: "isBoulevard", label: "On a boulevard" },
];

/** A seller completes their property's details: what their ad left out first, the rest to check. */
export function SellerForm({ token, title, initial, cities, areas }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<Record<string, string>>(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [showKnown, setShowKnown] = useState(false);

  if (sent) return <FormMessage state="sent" />;

  const fields = fieldsFor(v.subType ?? "");
  const { missing, known } = splitFields(fields, initial);
  const set = (key: string, value: string) => {
    setV((x) => ({ ...x, [key]: value, ...(key === "regionId" ? { localityId: "" } : {}) }));
    setErrs((x) => ({ ...x, [key]: "" }));
    setBanner("");
  };
  const fail = (e: Record<string, string>, message = "") => {
    setErrs(e);
    setBanner(message || (Object.keys(e).length ? "Please check the marked answers." : ""));
    setBusy(false);
    if (known.some((f) => e[f.key])) setShowKnown(true);
    shake(card.current);
    card.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const price = parseSortableNumber(v.pricePkr ?? "");
    const wrong: Record<string, string> = {};
    for (const f of fields) if (f.required && !v[f.key]?.trim()) wrong[f.key] = `${f.label} is needed`;
    if (v.pricePkr?.trim() && !(price >= 1000)) wrong.pricePkr = "Enter the price, like 1.5 Cr or 85 lakh";
    if (v.agree !== "yes") wrong.agree = "Please agree so we can list your property";
    if (Object.keys(wrong).length) return fail(wrong);
    setBusy(true);
    // only the questions on screen are sent: a plot never sends the beds typed before the kind was changed
    const keys = [...fields.map((f) => f.key), ...POSITION.map((p) => p.key), "sizeUnit", "name", "agree"];
    try {
      await sendSellerForm(token, { ...Object.fromEntries(keys.map((k) => [k, v[k]?.trim() ?? ""])), pricePkr: String(price) });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.errors && Object.keys(err.errors).length) return fail(err.errors);
      fail({}, err instanceof ApiError && err.status < 500 ? err.message : "We couldn't send it. Check your connection and try again.");
    }
  };

  const row = (f: FormField) => {
    const id = `sf-${f.key}`;
    const error = errs[f.key];
    const shared = { id, "aria-invalid": !!error, "aria-describedby": error ? `${id}-e` : undefined };
    const select = (value: string, onChange: (x: string) => void, children: React.ReactNode, props: React.SelectHTMLAttributes<HTMLSelectElement> = shared) => (
      <div className={`inp ${error ? "bad" : ""}`}>
        <select {...props} value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <Icon name="chevd" size={18} />
      </div>
    );
    const value = v[f.key] ?? "";
    const typed = parseSortableNumber(value);
    return (
      <div className="field" key={f.key}>
        <div className="lb">
          <label htmlFor={id}>{f.label}</label>
          {!f.required && <small>Optional</small>}
          {f.kind === "money" && typed >= 1000 && <small>{formatPkr(Math.round(typed))}</small>}
        </div>
        {f.kind === "type" &&
          select(
            value,
            (x) => set(f.key, x),
            <>
              <option value="">Pick one</option>
              {GROUPS.map((g) => (
                <optgroup key={g.group} label={g.label}>
                  {PROPERTY_TYPES.filter((t) => t.group === g.group).map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </>,
          )}
        {f.kind === "select" &&
          select(
            value,
            (x) => set(f.key, x),
            <>
              <option value="">Not sure</option>
              {f.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </>,
          )}
        {f.kind === "size" && (
          <div className="sf-two">
            <AuthInput id={id} type="text" inputMode="decimal" placeholder={f.placeholder} value={value} onChange={(e) => set(f.key, e.target.value)} error={error} errorId={`${id}-e`} />
            {select(
              v.sizeUnit ?? "MARLA",
              (x) => set("sizeUnit", x),
              Object.entries(SIZE_UNIT).map(([unit, label]) => (
                <option key={unit} value={unit}>
                  {label}
                </option>
              )),
              { "aria-label": "Size unit" },
            )}
          </div>
        )}
        {f.kind === "place" && (
          <div className="sf-two">
            {select(
              v.regionId ?? "",
              (x) => set("regionId", x),
              <>
                <option value="">City</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </>,
              { "aria-label": "City" },
            )}
            {select(
              value,
              (x) => set(f.key, x),
              <>
                <option value="">{v.regionId ? "Pick the area" : "Pick the city first"}</option>
                {areas
                  .filter((a) => a.regionId === v.regionId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </>,
              { ...shared, disabled: !v.regionId },
            )}
          </div>
        )}
        {f.kind === "long" && <textarea {...shared} className="sf-ta" rows={4} maxLength={2000} placeholder={f.placeholder} value={value} onChange={(e) => set(f.key, e.target.value)} />}
        {(f.kind === "text" || f.kind === "number" || f.kind === "money") && (
          <AuthInput id={id} type="text" inputMode={f.kind === "number" ? "numeric" : undefined} maxLength={f.kind === "text" ? 200 : 20} placeholder={f.placeholder} value={value} onChange={(e) => set(f.key, e.target.value)} error={error} errorId={`${id}-e`} prefix={f.kind === "money" ? "PKR" : undefined} />
        )}
        {f.hint && <small className="sf-hint">{f.hint}</small>}
        {error && <FieldError id={`${id}-e`}>{error}</FieldError>}
      </div>
    );
  };

  const tick = (key: string, label: React.ReactNode) => (
    <label className="chk" key={key}>
      <input type="checkbox" checked={v[key] === "yes"} onChange={(e) => set(key, e.target.checked ? "yes" : "")} aria-invalid={!!errs[key]} aria-describedby={errs[key] ? `sf-${key}-e` : undefined} />
      <span className="bx">
        <Icon name="check" size={14} strokeWidth={3.2} />
      </span>
      <span>{label}</span>
    </label>
  );

  return (
    <div className="fcard" ref={card}>
      <form className="view" noValidate onSubmit={submit}>
        <h1 className="ttl">Complete your property.</h1>
        <p className="sub">{title}</p>
        <div className="fields">
          {banner && <Banner>{banner}</Banner>}
          {missing.map(row)}
          <div className="field">
            <div className="lb">
              <span>Position</span>
              <small>Optional</small>
            </div>
            <div className="sf-ticks">{POSITION.map((p) => tick(p.key, p.label))}</div>
          </div>
          {known.length > 0 && (
            <section className="sf-known">
              <button type="button" className="lnk" aria-expanded={showKnown} onClick={() => setShowKnown((s) => !s)}>
                {showKnown ? "Hide what your ad says" : `Check what your ad says (${known.length})`}
              </button>
              {showKnown && <div className="fields">{known.map(row)}</div>}
            </section>
          )}
          <div className="field">
            <div className="lb">
              <label htmlFor="sf-name">Your name</label>
              <small>Optional</small>
            </div>
            <AuthInput id="sf-name" type="text" autoComplete="name" maxLength={80} value={v.name ?? ""} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="field">
            {tick(
              "agree",
              <>
                I can sell this property, and LEADS may list it with my ad&apos;s photos under its{" "}
                <a href={siteUrl("buyer", "/terms")} target="_blank" rel="noopener noreferrer" className="lnk">
                  Terms
                </a>
              </>,
            )}
            {errs.agree && <FieldError id="sf-agree-e">{errs.agree}</FieldError>}
          </div>
          <button type="submit" className="btn b-m full" aria-disabled={busy || undefined} aria-busy={busy || undefined}>
            {busy && <Spinner />}
            {busy ? "Sending…" : "Send details"}
          </button>
        </div>
      </form>
    </div>
  );
}
