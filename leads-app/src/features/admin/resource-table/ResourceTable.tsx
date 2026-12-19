"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Empty } from "@/components/ui/Empty";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import type { ActionResult } from "@/lib/admin/action-result";
import { listQuery, type Confirm, type ListAbilities, type ListParams, type ListResult, type Option, type ResourceConfig, type Row, type StatSet, type StatusMove } from "@/lib/admin/resource";
import { useOnline } from "@/lib/hooks/useOnline";
import { deleteRecords, moveRecord, restoreRecords, toggleRecords } from "./actions";
import { BulkBar } from "./BulkBar";
import { Cell } from "./Cell";
import { DetailsDialog } from "./DetailsDialog";
import { FilterBar } from "./FilterBar";
import { Menu } from "./Menu";
import { MoveDialog } from "./MoveDialog";
import { MoveSelect } from "./MoveSelect";
import { Pager } from "./Pager";
import { ReviewDialog, type Decision } from "./ReviewDialog";
import { RowButton } from "./RowButton";
import { SortHeader } from "./SortHeader";
import { Stats } from "./Stats";
import { StatusSelect } from "./StatusSelect";
import { Tabs } from "./Tabs";
import { useColumns } from "./useColumns";
import { useTableParams } from "./useTableParams";
import "./resource-table.css";

export type RowActionFn = (input: { ids: string[] }) => Promise<ActionResult<unknown>>;

type Props = {
  config: ResourceConfig;
  result: ListResult;
  params: ListParams;
  /** What this person may do here (abilitiesFor). */
  can: ListAbilities;
  stats?: StatSet;
  /** Filter choices loaded from the database, by key. */
  options?: Record<string, Option[]>;
  /** The list's own action: runs straight away… */
  rowAction?: RowActionFn;
  /** …or opens the record with these decisions on it. */
  review?: { title: string; decisions: Decision[] };
  /** A screen's own buttons in each row. */
  rowExtras?: (row: Row) => ReactNode;
  /** Shown between the page header and the stats, e.g. the live crawl on Sources. */
  intro?: ReactNode;
};

type Open = { what: "view" | "review"; row: Row };
type Ask = Confirm & { run: () => void };

const RESTORABLE_TEXT = "It moves to the Deleted tab, where you can restore it.";
const NO_RIGHT = "you don't have this permission";
const OFFLINE = "You're offline. Changes are paused until you're back.";
const DELETED_TAB: Option = { value: "archived", label: "Deleted" };

/**
 * The list engine: every admin list screen is this component with a config and a query. Top to
 * bottom: title, stats, tabs, filters, the table, and the page controls.
 */
export function ResourceTable({ config, result, params, can, stats, options = {}, rowAction, review, rowExtras, intro }: Props) {
  const toast = useToast();
  const router = useRouter();
  const online = useOnline();
  const { pending, set, hrefFor } = useTableParams(params);
  const columns = useColumns(config.resource, config.columns);
  const [, startAction] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Open | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [moving, setMoving] = useState<{ id: string; move: StatusMove } | null>(null);
  const [gone, hide] = useOptimistic<Set<string>, string[]>(new Set(), (s, ids) => new Set([...s, ...ids]));

  const inDeleted = !!config.restorable && params.tab === DELETED_TAB.value;
  const rows = result.rows.filter((r) => !gone.has(r.id));
  const sortKeys = config.columns.flatMap((c) => (c.sort ? [c.sort] : []));
  const first = (params.page - 1) * params.size + 1;
  const formHref = config.formHref;
  /** Why a row button is greyed, or false when it works. A row with form fields but no values can't be edited now (a finished campaign). */
  const offFor = (row: Row) => ({
    edit: row.deleted ? "restore it first" : row.locked ? "this is you" : !config.perms.update || !formHref || (!!config.fields && !row.values) ? "can't be edited" : !can.update && NO_RIGHT,
    act: row.deleted ? "restore it first" : !row.action ? "not needed now" : !acts && NO_RIGHT,
    remove: row.locked ? "this is you" : !config.perms.delete ? "can't be deleted" : !can.delete && NO_RIGHT,
  });
  const acts = can.run && (!!rowAction || !!review);
  const bulkRun = acts && !!rowAction && !!config.rowAction?.bulk && !inDeleted;
  const selectable = can.delete || bulkRun;
  const close = () => setOpen(null);
  /** Add and edit are pages of their own: <formHref>/new and <formHref>/<id>. */
  const openForm = (row: Row | null) => (!online ? toast(OFFLINE) : formHref && router.push(`${formHref}/${row?.id ?? "new"}`));

  // a new page of rows clears the selection
  const [rowsKey, setRowsKey] = useState(result.rows);
  if (rowsKey !== result.rows) {
    setRowsKey(result.rows);
    setPicked(new Set());
  }

  const report = (r: ActionResult<unknown>, undo?: () => void) => {
    if (!r.ok) toast(r.error);
    else toast(r.message, r.undo && undo ? { undo } : undefined);
  };
  /** Runs a change, unless there is no connection. */
  const change = (run: () => Promise<void>) => (online ? startAction(run) : toast(OFFLINE));
  const askFirst = (confirm: Confirm | undefined, run: () => void) => (!online ? toast(OFFLINE) : confirm ? setAsk({ ...confirm, run }) : run());

  const restore = (ids: string[]) =>
    change(async () => {
      hide(ids);
      setPicked(new Set());
      report(await restoreRecords({ resource: config.resource, ids }));
    });
  const remove = (ids: string[]) =>
    askFirst(
      { title: ids.length === 1 ? `Delete this ${config.noun}?` : `Delete ${ids.length} selected?`, text: config.restorable ? RESTORABLE_TEXT : (config.deleteText ?? "This can't be undone."), label: "Delete" },
      () =>
        change(async () => {
          hide(ids);
          setPicked(new Set());
          report(await deleteRecords({ resource: config.resource, ids }), () => restore(ids));
        }),
    );
  const switchTo = (row: Row, on: boolean) => {
    const run = (to: boolean) => change(async () => report(await toggleRecords({ resource: config.resource, ids: [row.id], on: to }), () => run(!to)));
    // only switching off asks first
    askFirst(on ? undefined : row.toggle?.confirm, () => run(on));
  };
  /** A change that needs no words is made at once; the others open a dialog. */
  const moveTo = (row: Row, move: StatusMove) => {
    if (!online) return toast(OFFLINE);
    if (move.text || move.ask) return setMoving({ id: row.id, move });
    change(async () => report(await moveRecord({ resource: config.resource, id: row.id, to: move.value })));
  };
  const act = (row: Row) => {
    if (review) return setOpen({ what: "review", row });
    askFirst(row.action?.confirm, () => runAction([row.id]));
  };
  const runAction = (ids: string[]) =>
    rowAction &&
    change(async () => {
      setPicked(new Set());
      report(await rowAction({ ids }));
    });

  const pick = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const allOn = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const exportHref = (format: "pdf" | "csv") => {
    const q = new URLSearchParams(listQuery({ ...params, page: 1 }));
    q.set("format", format);
    q.set("cols", columns.visible.map((c) => c.key).join(","));
    return `/api/admin/export/${config.resource}?${q}`;
  };

  return (
    <>
      <PageHeader
        title={config.title}
        sub={config.sub}
        actions={
          <>
            {can.export && (
              <Menu label="Export" icon="download">
                <a className="menu-i" href={exportHref("pdf")} download>
                  PDF
                </a>
                <a className="menu-i" href={exportHref("csv")} download>
                  CSV (Excel)
                </a>
              </Menu>
            )}
            {config.addLabel && formHref && can.create && (
              <Button variant="primary" icon="plus" onClick={() => openForm(null)}>
                {config.addLabel}
              </Button>
            )}
          </>
        }
      />
      {intro}
      {stats && <Stats resource={config.resource} set={stats} />}
      <Tabs tabs={[...(config.tabs ?? []), ...(config.restorable ? [DELETED_TAB] : [])]} current={params.tab} counts={result.counts} onPick={(tab) => set({ tab })} />
      <FilterBar config={config} params={params} options={options} set={set} />

      <div className="t-bar">
        {picked.size > 0 && (
          <BulkBar
            count={picked.size}
            action={bulkRun && rows.some((r) => picked.has(r.id) && r.action) ? { label: config.rowAction!.label, run: () => runAction([...picked]) } : undefined}
            remove={can.delete ? (inDeleted ? { label: "Restore", run: () => restore([...picked]) } : { label: "Delete", run: () => remove([...picked]) }) : undefined}
            onClear={() => setPicked(new Set())}
          />
        )}
        <Menu label="Columns" icon="columns">
          {config.columns.map((c) => (
            <label key={c.key} className="menu-i">
              <input className="cbx" type="checkbox" checked={columns.visible.includes(c)} disabled={c.fixed} onChange={() => columns.toggle(c.key)} />
              {c.label}
            </label>
          ))}
          {columns.changed && (
            <button type="button" className="menu-i menu-r" onClick={columns.reset}>
              Reset to default
            </button>
          )}
        </Menu>
      </div>

      <section className={cx("card rtable", pending && "busy")} aria-busy={pending || undefined}>
        <div className="scroll">
          <table className="t">
            <caption className="sr-only">{config.title}</caption>
            <thead>
              <tr>
                {selectable && (
                  <th className="ck">
                    <input className="cbx" type="checkbox" aria-label="Select all on this page" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(rows.map((r) => r.id)))} />
                  </th>
                )}
                <th>S.No</th>
                {columns.visible.map((c) => (
                  <SortHeader key={c.key} col={c} sort={params.sort} sortKeys={sortKeys} onSort={(sort) => set({ sort, page: 1 })} />
                ))}
                <th className="end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const live = !row.deleted;
                const off = offFor(row);
                return (
                  <tr key={row.id} className={cx(picked.has(row.id) && "pick")}>
                    {selectable && (
                      <td className="ck">
                        <input className="cbx" type="checkbox" aria-label={`Select row ${first + i}`} checked={picked.has(row.id)} disabled={row.locked} onChange={() => pick(row.id)} />
                      </td>
                    )}
                    <td className="num">{first + i}</td>
                    {columns.visible.map((c) => (
                      <td key={c.key}>
                        {c.type === "status" && config.toggle && row.toggle && can.toggle && live ? (
                          <StatusSelect labels={config.toggle} on={row.toggle.on} onChange={(on) => switchTo(row, on)} />
                        ) : c.key === config.moveColumn && row.moves?.length && can.move && live ? (
                          <MoveSelect now={row.cells[c.key]} moves={row.moves} label={c.label} onPick={(m) => moveTo(row, m)} />
                        ) : (
                          <Cell col={c} v={row.cells[c.key]} />
                        )}
                      </td>
                    ))}
                    <td className="end">
                      <div className="acts">
                        {rowExtras?.(row)}
                        <RowButton icon="eye" label="View" onClick={() => setOpen({ what: "view", row })} />
                        <RowButton icon="pen" label="Edit" off={off.edit} onClick={() => openForm(row)} />
                        {config.rowAction && <RowButton icon={config.rowAction.icon} label={config.rowAction.label} off={off.act} onClick={() => act(row)} />}
                        {live ? <RowButton icon="trash" label="Delete" danger off={off.remove} onClick={() => remove([row.id])} /> : <RowButton icon="refresh" label="Restore" off={off.remove} onClick={() => restore([row.id])} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && (
          <Empty art="house" title="Nothing here">
            {params.q || Object.keys(params.f).length > 0 ? "Try another filter or clear the search." : (config.emptyHint ?? "New records show up here as they arrive.")}
          </Empty>
        )}
        <Pager page={params.page} size={params.size} total={result.total} hrefFor={hrefFor} set={set} />
      </section>

      {open?.what === "view" && (
        <DetailsDialog config={config} row={open.row} onClose={close} onEdit={!offFor(open.row).edit ? () => openForm(open.row) : undefined} />
      )}
      {open?.what === "review" && review && <ReviewDialog config={config} row={open.row} title={review.title} decisions={review.decisions} onClose={close} />}
      {moving && <MoveDialog resource={config.resource} id={moving.id} move={moving.move} onClose={() => setMoving(null)} />}
      {ask && (
        <ConfirmDialog
          title={ask.title}
          text={ask.text}
          confirmLabel={ask.label}
          onConfirm={() => {
            ask.run();
            setAsk(null);
          }}
          onCancel={() => setAsk(null)}
        />
      )}
    </>
  );
}
