"use client";

type Props = {
  count: number;
  action?: { label: string; run: () => void };
  remove?: { label: "Delete" | "Restore"; run: () => void };
  onClear: () => void;
};

/** Over the table while rows are ticked. */
export function BulkBar({ count, action, remove, onClear }: Props) {
  return (
    <div className="bulk" role="region" aria-label="Selected rows">
      <span aria-live="polite">{count} selected</span>
      {action && (
        <button className="btn sm" type="button" onClick={action.run}>
          {action.label}
        </button>
      )}
      {remove && (
        <button className="btn sm" type="button" onClick={remove.run}>
          {remove.label}
        </button>
      )}
      <button className="btn sm ghost" type="button" onClick={onClear}>
        Clear
      </button>
    </div>
  );
}
