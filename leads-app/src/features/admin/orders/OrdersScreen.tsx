"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { Field, TextInput } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Row } from "@/lib/admin/resource";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { payCashbackAction } from "./actions";

type Props = Omit<ComponentProps<typeof ResourceTable>, "review" | "rowAction" | "rowExtras">;

/** Orders, plus Cashback paid on a package that ended with missed leads. */
export function OrdersScreen(list: Props) {
  const [paying, setPaying] = useState<Row | null>(null);
  return (
    <>
      <ResourceTable
        {...list}
        rowExtras={(row) =>
          row.meta?.cashback ? <RowButton icon="wallet" label="Cashback paid" off={!list.can.update && "you don't have this permission"} onClick={() => setPaying(row)} /> : null
        }
      />
      {paying?.meta?.cashback && <CashbackDialog row={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

function CashbackDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const missed = Number(row.meta?.missed ?? 0);

  const pay = () =>
    start(async () => {
      const r = await payCashbackAction({ orderId: row.id, reference });
      if (!r.ok) {
        setError(r.fieldErrors?.reference ?? null);
        toast(r.error);
        return;
      }
      toast(r.message);
      onClose();
      router.refresh();
    });

  return (
    <Modal
      title="Cashback paid?"
      onClose={pending ? () => {} : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} onClick={pay}>
            Mark as paid
          </Button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        {row.meta?.customer} is owed {row.meta?.cashback} for {missed} missed {missed === 1 ? "lead" : "leads"}. Send the money first: this only records it and tells them.
      </p>
      <Field label="Transfer reference" hint="The bank or wallet transaction ID, so it can be traced" error={error}>
        <TextInput value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} placeholder="Optional" />
      </Field>
    </Modal>
  );
}
