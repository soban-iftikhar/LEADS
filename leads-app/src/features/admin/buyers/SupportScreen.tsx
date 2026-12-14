"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import type { ListParams, ListResult, ResourceConfig } from "@/lib/admin/resource";
import { useLoaded } from "@/lib/hooks/useLoaded";
import { supportDetailsAction, toggleSupportAction } from "./actions";
import "../users/users.css";

/** Messages and complaints: the list engine plus a Read button that opens the full text. */
export function SupportScreen({ config, result, params }: { config: ResourceConfig; result: ListResult; params: ListParams }) {
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  return (
    <>
      <ResourceTable
        config={config}
        result={result}
        params={params}
        rowAction={toggleSupportAction}
        rowExtras={(row) => (
          <button className="btn xs" type="button" onClick={() => setOpen({ id: row.id, name: row.meta?.name ?? "Message" })}>
            Read
          </button>
        )}
      />
      {open && <SupportDialog key={open.id} {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

function SupportDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const { data, error } = useLoaded(() => supportDetailsAction({ id }));
  return (
    <Modal
      title={name}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          {data?.phone && (
            <Button variant="primary" icon="phone" href={`tel:${data.phone}`}>
              Call
            </Button>
          )}
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p className="u-wait">Loading…</p>}
      {data && (
        <>
          <dl className="u-facts">
            {data.lines.map((l) => (
              <div key={l.label}>
                <dt>{l.label}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
          <p className="u-body">{data.body}</p>
        </>
      )}
    </Modal>
  );
}
