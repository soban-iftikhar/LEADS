import Link from "next/link";
import { useId, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import "./form-page.css";

/** Head of a form that has a page to itself: back on the left, the title in the middle. */
export function FormHead({ title, sub, back, actions }: { title: string; sub: string; back?: string; actions?: ReactNode }) {
  return (
    <header className="fp-h">
      <span>
        {back && (
          <Link href={back} className="ib" aria-label="Back">
            <Icon name="back" size={19} />
          </Link>
        )}
      </span>
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <span className="r">{actions}</span>
    </header>
  );
}

/** One part of a form: heading, a line, then its fields in `cols` columns. */
export function FormSection({ title, sub, cols = 2, aside, children }: { title: string; sub?: string; cols?: 2 | 3; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="fp-s">
      <div className="fp-t">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {aside}
      </div>
      <div className={cx("fp-g", cols === 3 && "three")}>{children}</div>
    </section>
  );
}

type ControlProps = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };
type FieldProps = { label: string; required?: boolean; hint?: string; error?: string; /** Right of the label, like 12/180. */ count?: string; wide?: boolean; children: (props: ControlProps) => ReactNode };

/** Label with a star when needed, the control, then its hint or what is wrong. */
export function FormField({ label, required, hint, error, count, wide, children }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cx("fld", wide && "wide")}>
      <div className="fp-l">
        <label htmlFor={id}>
          {label}
          {required && (
            <span className="req" aria-hidden="true">
              {" "}
              *
            </span>
          )}
        </label>
        {count && <small className="num">{count}</small>}
      </div>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-n` : undefined })}
      {note && (
        <div id={`${id}-n`} className={error ? "fmsg" : "fhint"} role={error ? "alert" : undefined}>
          {error && <Icon name="alert" size={14} />}
          {note}
        </div>
      )}
    </div>
  );
}

/** A text box in the panel's frame. */
export const Box = ({ bad, children }: { bad?: boolean; children: ReactNode }) => <div className={cx("inp", bad && "bad")}>{children}</div>;
