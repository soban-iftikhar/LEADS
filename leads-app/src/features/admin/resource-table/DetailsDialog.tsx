"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { RecordDetails, ResourceConfig, Row } from "@/lib/admin/resource";
import { useLoaded } from "@/lib/hooks/useLoaded";
import { recordDetailsAction } from "./actions";
import { Cell } from "./Cell";

type Props = { config: ResourceConfig; row: Row; title?: string; onClose: () => void; onEdit?: () => void; /** Replaces the footer (approve / reject). */ footer?: ReactNode; children?: ReactNode };

/** Everything about one record: every column, shown on the table or not, plus what has no column. */
export function DetailsDialog({ config, row, title, onClose, onEdit, footer, children }: Props) {
  const { data, error } = useLoaded(() => recordDetailsAction({ resource: config.resource, id: row.id }));
  return (
    <Modal
      wide
      title={title ?? `${config.noun[0]!.toUpperCase()}${config.noun.slice(1)} details`}
      onClose={onClose}
      footer={
        footer ?? (
          <>
            <Button onClick={onClose}>Close</Button>
            {onEdit && (
              <Button variant="primary" onClick={onEdit}>
                Edit
              </Button>
            )}
          </>
        )
      }
    >
      <dl className="rec">
        {config.columns.map((c) => (
          <div key={c.key}>
            <dt>{c.label}</dt>
            <dd>
              <Cell col={{ ...c, type: c.type === "long" ? "text" : c.type }} v={row.cells[c.key]} />
            </dd>
          </div>
        ))}
        {data?.lines?.map((l) => (
          <div key={l.label}>
            <dt>{l.label}</dt>
            <dd>{l.value}</dd>
          </div>
        ))}
      </dl>
      <Extra data={data} error={error} />
      {children}
    </Modal>
  );
}

function Extra({ data, error }: { data: RecordDetails | null | undefined; error: string | null | undefined }) {
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      {data.body && (
        <section className="rec-b">
          <h3>{data.body.label}</h3>
          <p>{data.body.text}</p>
        </section>
      )}
      {!!data.images?.length && (
        <section className="rec-b">
          <h3>Photos</h3>
          <div className="rec-p">
            {data.images.map((src) => (
              <a key={src} href={src} target="_blank" rel="noreferrer">
                {/* portal photos come from many hosts, so they can't go through next/image */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
              </a>
            ))}
          </div>
        </section>
      )}
      {data.link && (
        <a className="lnk" href={data.link.href} target="_blank" rel="noreferrer">
          {data.link.label}
        </a>
      )}
    </>
  );
}
