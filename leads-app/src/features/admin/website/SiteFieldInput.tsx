"use client";

import { Button } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { Box, FormField } from "@/features/admin/form-page/FormPage";
import { ImagePicker } from "@/features/admin/form-page/ImagePicker";
import { emptyRow, type RowsField, type SimpleField, type SiteField } from "@/lib/site-content/fields";

type Row = Record<string, string | boolean>;
type Props<F, V> = { name: string; field: F; value: V; errors: Record<string, string>; disabled: boolean; onChange: (value: V) => void };

/** The right control for one piece of website content. */
export function SiteFieldInput({ field, value, onChange, ...rest }: Props<SiteField, unknown>) {
  if (field.kind === "rows") return <Rows {...rest} field={field} value={value as Row[]} onChange={onChange} />;
  return <Simple {...rest} field={field} value={value as string | boolean} onChange={onChange} />;
}

function Simple({ name, field: f, value, errors, disabled, onChange }: Props<SimpleField, string | boolean>) {
  if (f.kind === "show")
    return (
      <label className={cx("fp-c", f.wide && "wide")}>
        <input type="checkbox" className="cbx" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        <span>
          {f.label}
          {f.hint && <small>{f.hint}</small>}
        </span>
      </label>
    );
  const v = String(value ?? "");
  const error = errors[name];
  const isText = f.kind !== "pick";
  return (
    <FormField label={f.label} required={isText && !f.optional} wide={f.wide} hint={f.hint} error={error} count={f.kind === "area" ? `${v.length}/${f.max}` : undefined}>
      {(p) =>
        f.kind === "area" ? (
          <textarea {...p} className={cx("ta", error && "bad")} rows={3} maxLength={f.max} value={v} onChange={(e) => onChange(e.target.value)} />
        ) : f.kind === "image" ? (
          <ImagePicker id={p.id} value={v} invalid={!!error} disabled={disabled} onChange={onChange} />
        ) : (
          <Box bad={!!error}>
            {f.kind === "pick" ? (
              <select {...p} value={v} onChange={(e) => onChange(e.target.value)}>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input {...p} maxLength={f.max} placeholder={f.kind === "link" ? "https://" : undefined} value={v} onChange={(e) => onChange(e.target.value)} />
            )}
          </Box>
        )
      }
    </FormField>
  );
}

function Rows({ name, field: f, value, errors, disabled, onChange }: Props<RowsField, Row[]>) {
  const swap = (i: number, to: number) => {
    const next = [...value];
    [next[i], next[to]] = [next[to]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="wide ws-r">
      <div className="ws-rh">
        <div>
          <b>{f.label}</b>
          {f.hint && <small>{f.hint}</small>}
        </div>
        {!disabled && value.length < f.max && (
          <Button size="sm" icon="plus" onClick={() => onChange([...value, emptyRow(f)])}>
            {f.add}
          </Button>
        )}
      </div>
      {errors[name] && (
        <div className="fmsg" role="alert">
          <Icon name="alert" size={14} />
          {errors[name]}
        </div>
      )}
      {value.length === 0 && <p className="fhint">Nothing here yet.</p>}
      {value.map((row, i) => (
        // rows have no id of their own and every control in them is controlled, so the place is the key
        <div key={i} className="ws-row">
          <span className="num">{i + 1}</span>
          <div className="fp-g three">
            {Object.entries(f.item).map(([k, sub]) => (
              <Simple key={k} name={`${name}.${i}.${k}`} field={sub} value={row[k] ?? ""} errors={errors} disabled={disabled} onChange={(x) => onChange(value.map((r, n) => (n === i ? { ...r, [k]: x } : r)))} />
            ))}
          </div>
          {!disabled && (
            <div className="ws-a">
              <button type="button" className="ib sm ghost up" aria-label={`Move ${i + 1} up`} title="Move up" disabled={i === 0} onClick={() => swap(i, i - 1)}>
                <Icon name="chevd" size={16} />
              </button>
              <button type="button" className="ib sm ghost" aria-label={`Move ${i + 1} down`} title="Move down" disabled={i === value.length - 1} onClick={() => swap(i, i + 1)}>
                <Icon name="chevd" size={16} />
              </button>
              <button type="button" className="ib sm ghost del" aria-label={`Delete ${i + 1}`} title="Delete" disabled={value.length <= f.min} onClick={() => onChange(value.filter((_, n) => n !== i))}>
                <Icon name="trash" size={16} />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
