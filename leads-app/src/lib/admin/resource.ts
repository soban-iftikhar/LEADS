import { z } from "zod";
import type { IconName } from "@/components/ui/icons";
import { can, parsePermission, type Grants, type Permission } from "@/lib/access/modules";
import type { Option } from "@/lib/options";
import { PAGE_SIZE, PAGE_SIZES, SEARCH_MAX } from "./constants";

/**
 * The generic list engine's contract. A list screen is a ResourceConfig (columns, filters, form
 * fields, tabs, actions) plus a service that returns ListResult for ListParams. Everything here
 * crosses from server to client, so it is plain data: no functions.
 */

export type { Option };
export type PillTone = "ok" | "warn" | "info" | "neutral" | "acc";

/** `status` is a pill that becomes an on/off dropdown when the row can be switched. */
export type ColumnType = "text" | "long" | "num" | "money" | "pill" | "bar" | "status";
export type Column = {
  key: string;
  label: string;
  type: ColumnType;
  /** Sort key sent as ?sort=<key>.asc; omitted = not sortable. */
  sort?: string;
  /** Always shown: can't be unticked in Columns. */
  fixed?: boolean;
  /** Not shown until someone ticks it in Columns. View always has it. */
  off?: boolean;
};

export type CellValue =
  | string
  | number
  | null
  | { label: string; tone: PillTone } // pill
  | { value: number; max: number }; // bar (delivered of bought)

export type FilterKind = "select" | "text" | "range" | "date";
export type Filter = {
  key: string;
  label: string;
  kind: FilterKind;
  /** Static choices; a page can pass choices loaded from the database under the same key. */
  options?: Option[];
  /** Sits under "More filters". */
  more?: boolean;
};

/** `check` is a yes/no box: its value is "yes" or "". */
export type FieldKind = "text" | "number" | "select" | "email" | "tel" | "textarea" | "date" | "check";
export type Field = {
  key: string;
  label: string;
  kind: FieldKind;
  /** Static choices; a page can pass choices loaded from the database under the same key. */
  options?: Option[];
  hint?: string;
  placeholder?: string;
  /** What a new record starts with. */
  default?: string;
  /** Takes the whole row of the form instead of one column. Text areas always do. */
  wide?: boolean;
  /** Only shown when adding (e.g. a phone number that can't change later). */
  createOnly?: boolean;
  /** Only shown when editing (e.g. a status a new record can't have yet). */
  editOnly?: boolean;
  required?: boolean;
  /** Only shown while another field has one of these values (e.g. agency details for agencies). */
  when?: { key: string; in: string[] };
  /** Heading above this field, to start a new part of the form. */
  section?: string;
};

/** What a person may do on a list, worked out from their grants (configFor). */
export type ListAbilities = { create: boolean; update: boolean; delete: boolean; export: boolean; toggle: boolean; move: boolean; run: boolean };

export type ResourceConfig = {
  /** Key for delete/restore, details and export. */
  resource: string;
  title: string;
  sub: string;
  /** Singular noun for messages: "1 listing deleted". */
  noun: string;
  columns: Column[];
  tabs?: Option[];
  filters?: Filter[];
  fields?: Field[];
  /** Shows the Add button with this label. */
  addLabel?: string;
  /** Add and edit open as a page of their own: <formHref>/new and <formHref>/<id>. */
  formHref?: string;
  /** Under the title of the add page, like "A property a customer is selling". */
  formSub?: string;
  /** The permission behind each button. A missing one means the list doesn't have that button. */
  perms: Partial<Record<keyof ListAbilities, Permission>>;
  /** Deleted rows are kept on a Deleted tab and can be restored. */
  restorable?: boolean;
  /** Said before a delete that can't be undone. */
  deleteText?: string;
  /** Labels of the on/off dropdown in the status column. */
  toggle?: { on: string; off: string };
  /** The pill column that becomes a dropdown on rows with `moves` (DR-64). */
  moveColumn?: string;
  /** The list's own action (Approve, Invite…). */
  rowAction?: { label: string; icon: IconName; bulk?: boolean };
  emptyHint?: string;
};

export type Confirm = { title: string; text: string; label: string };

/** A status a record can be set to from where it is now. */
export type StatusMove = {
  value: string;
  label: string;
  /** What happens, said before the change. Without it (and without `ask`) the change is made at once. */
  text?: string;
  /** It needs a reason first; this is the question. */
  ask?: string;
};

export type Row = {
  id: string;
  cells: Record<string, CellValue>;
  deleted?: boolean;
  /** The status dropdown of this row; missing = it shows as a plain pill. */
  toggle?: { on: boolean; confirm?: Confirm };
  /** Statuses this row can be set to by hand; missing = its status is a plain pill. */
  moves?: StatusMove[];
  /** This row can take the list's action now. */
  action?: { confirm?: Confirm } | null;
  /** false: no edit or delete on this row (your own account). */
  locked?: boolean;
  /** Plain facts a screen's own row buttons need (status, name…). */
  meta?: Record<string, string>;
  /** Current values for the edit form, keyed by field. */
  values?: Record<string, string>;
};

export type ListResult = { rows: Row[]; total: number; counts: Record<string, number> };

/** One number above a list. */
export type Stat = { label: string; value: string | number; icon: IconName; tone?: PillTone };

/**
 * The numbers above a list, in reading order: the total, the types it is made of (together they
 * make the total), then on and off at the far right. `more` opens between the two.
 */
export type StatSet = { total: Stat; types: Stat[]; ends: Stat[]; more?: Stat[] };

/** What View shows besides the columns: longer text, photos and facts that have no column. */
export type RecordDetails = { lines?: { label: string; value: string }[]; body?: { label: string; text: string }; images?: string[]; link?: { label: string; href: string } };

const NOTHING: ListAbilities = { create: false, update: false, delete: false, export: false, toggle: false, move: false, run: false };

/** The buttons one person gets on a list. */
export function abilitiesFor(config: ResourceConfig, grants: Grants): ListAbilities {
  const out = { ...NOTHING };
  for (const k of Object.keys(out) as (keyof ListAbilities)[]) {
    const p = config.perms[k];
    out[k] = !!p && can(grants, ...parsePermission(p));
  }
  return out;
}

const token = (max: number) => z.string().trim().regex(new RegExp(`^[a-z0-9_-]{1,${max}}$`, "i"));
const FILTER_PREFIX = "f_";
const FILTERS_MAX = 20;

/** Filters travel as ?f_<key>=<value>. Values are only ever matched by a service's own filter map. */
function filtersOf(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = k.startsWith(FILTER_PREFIX) ? k.slice(FILTER_PREFIX.length) : "";
    const value = v.trim().slice(0, SEARCH_MAX);
    if (/^[a-zA-Z]{1,30}$/.test(key) && value && Object.keys(out).length < FILTERS_MAX) out[key] = value;
  }
  return out;
}

const scalarSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX).catch(""),
  tab: token(24).catch("all"),
  sort: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}\.(asc|desc)$/).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  size: z.coerce.number().refine((n) => (PAGE_SIZES as readonly number[]).includes(n)).catch(PAGE_SIZE),
});
export type ListParams = z.infer<typeof scalarSchema> & { f: Record<string, string> };

/** Next.js searchParams (string | string[]) to plain strings, first value wins. */
export function firstValues(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s !== undefined) out[k] = s;
  }
  return out;
}

/** URL state of every list: ?q=&tab=&f_<key>=&sort=field.asc&page=&size= (invalid values fall back). */
export const parseListParams = (sp: Record<string, string | string[] | undefined>): ListParams => {
  const raw = firstValues(sp);
  return { ...scalarSchema.parse(raw), f: filtersOf(raw) };
};

/** Query string for the same list (empty values and defaults left out). */
export function listQuery(p: Partial<ListParams>): string {
  const q = new URLSearchParams();
  if (p.q) q.set("q", p.q);
  if (p.tab && p.tab !== "all") q.set("tab", p.tab);
  for (const [k, v] of Object.entries(p.f ?? {})) if (v) q.set(FILTER_PREFIX + k, v);
  if (p.sort) q.set("sort", p.sort);
  if (p.size && p.size !== PAGE_SIZE) q.set("size", String(p.size));
  if (p.page && p.page > 1) q.set("page", String(p.page));
  return q.toString();
}

/** skip/take for a page of a list (an export reads bigger pages). */
export const pageWindow = (p: Pick<ListParams, "page" | "size">, take: number = p.size) => ({ skip: (p.page - 1) * take, take });

/** "US-3F2A1B": a short number for any record, from its database id. Searching for it finds the record. */
export const shortRef = (prefix: string, id: string) => `${prefix}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

/** A list service: one page of rows for the URL state. `viewer` is the person looking (exports leave it out). */
export type ListFn = (params: ListParams, take?: number, viewer?: { id: string }) => Promise<ListResult>;
