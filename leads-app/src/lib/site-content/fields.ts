import { z } from "zod";
import type { IconName } from "@/components/ui/icons";
import { isOwnImage, isSiteLink } from "@/lib/media-url";

/**
 * What one piece of website content can be. `value` is today's text: it is what the site shows
 * until somebody changes it in Website Settings, and what "Back to original" returns to.
 */

type Base = {
  label: string;
  hint?: string;
  /** Starts a new group with this heading. */
  group?: string;
  /** Takes the whole row in the form. */
  wide?: boolean;
};
export type TextField = Base & { kind: "text" | "area" | "link" | "image"; value: string; max: number; /** May stay empty; the site then leaves it out. */ optional?: boolean; format?: "phone" | "email" };
export type ShowField = Base & { kind: "show"; value: boolean };
export type PickField = Base & { kind: "pick"; value: string; options: readonly { value: string; label: string }[] };
export type SimpleField = TextField | ShowField | PickField;
export type RowsField<V = Record<string, string | boolean>> = Base & { kind: "rows"; item: Record<string, SimpleField>; value: V[]; min: number; max: number; add: string; /** At most one row with the same value here. */ unique?: string };
export type SiteField = SimpleField | RowsField;

export type SiteSection = { label: string; title: string; sub: string; fields: Record<string, SiteField> };
export type SitePage = { label: string; icon: IconName; site: "buyer" | "sell"; path: string; sections: Record<string, SiteSection> };

type TextOptions = Partial<Pick<TextField, "max" | "hint" | "group" | "optional" | "wide" | "format">>;

export const text = (label: string, value: string, o: TextOptions = {}): TextField => ({ kind: "text", label, value, max: 120, ...o });
export const area = (label: string, value: string, o: TextOptions = {}): TextField => ({ kind: "area", label, value, max: 400, wide: true, ...o });
export const link = (label: string, value: string, o: TextOptions = {}): TextField => ({ kind: "link", label, value, max: 300, ...o });
export const show = (label = "Show this section", o: Omit<Base, "label"> = {}): ShowField => ({ kind: "show", label, value: true, wide: true, ...o });
export const pick = (label: string, value: string, options: PickField["options"], o: Omit<Base, "label"> = {}): PickField => ({ kind: "pick", label, value, options, ...o });

/** What a field holds. */
type Held<F> = F extends { kind: "show" } ? boolean : F extends { kind: "rows"; value: infer V } ? V : string;

/** A list of the same small form: steps, questions, social links. */
export function rows<const I extends Record<string, SimpleField>>(label: string, add: string, item: I, value: { [K in keyof I]: Held<I[K]> }[], o: Omit<Base, "label"> & { min?: number; max?: number; unique?: keyof I & string } = {}) {
  return { kind: "rows" as const, label, add, item, value, min: 1, max: 12, wide: true, ...o };
}

/** The content of one page, section by section, with the types of its fields. */
export type ContentOf<P extends SitePage> = { [S in keyof P["sections"]]: { [F in keyof P["sections"][S]["fields"]]: Held<P["sections"][S]["fields"][F]> } };

// ---------------------------------------------------------------- checks

const FORMAT = {
  phone: [(v: string) => /^\+?[0-9][0-9 ()-]{6,}$/.test(v), "Enter a valid phone number"],
  email: [(v: string) => z.email().safeParse(v).success, "Enter a valid email"],
} as const;

function simpleSchema(f: SimpleField): z.ZodType {
  if (f.kind === "show") return z.boolean();
  if (f.kind === "pick") return z.string().refine((v) => f.options.some((o) => o.value === v), "Choose one");
  let s = z.string().trim().max(f.max, `At most ${f.max} characters`);
  if (!f.optional) s = s.min(1, `${f.label} is needed`);
  const [ok, message] = f.kind === "link" ? ([isSiteLink, "Start with / for our own page, or https://"] as const) : f.kind === "image" ? ([isOwnImage, "Upload the image"] as const) : f.format ? FORMAT[f.format] : [];
  return ok ? s.refine((v) => v === "" || ok(v), message) : s;
}

export function fieldSchema(f: SiteField): z.ZodType {
  if (f.kind !== "rows") return simpleSchema(f);
  const item = z.object(Object.fromEntries(Object.entries(f.item).map(([k, sub]) => [k, simpleSchema(sub)])));
  const list = z.array(item).min(f.min, f.min === 1 ? "Keep at least one" : `Keep at least ${f.min}`).max(f.max, `At most ${f.max}`);
  const { unique } = f;
  return unique ? list.refine((v) => new Set(v.map((r) => r[unique])).size === v.length, `Each ${f.item[unique]?.label.toLowerCase()} only once`) : list;
}

export const sectionSchema = (s: SiteSection) => z.object(Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, fieldSchema(f)])));

/** A new, empty row of a list. */
export const emptyRow = (f: RowsField): Record<string, string | boolean> => Object.fromEntries(Object.entries(f.item).map(([k, i]) => [k, i.kind === "text" || i.kind === "area" || i.kind === "link" || i.kind === "image" ? "" : i.value]));

/** Puts live facts into a text: "Property in {city}" with { city: "Islamabad" }. Unknown names stay as they are typed. */
export const fill = (value: string, facts: Record<string, string | number>) => value.replace(/\{(\w+)\}/g, (all, name: string) => (Object.hasOwn(facts, name) ? String(facts[name]) : all));
