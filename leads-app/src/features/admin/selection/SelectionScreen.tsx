"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Row } from "@/lib/admin/resource";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { inviteProperties, makeListingAction } from "./actions";

type Props = Omit<ComponentProps<typeof ResourceTable>, "review" | "rowAction" | "rowExtras">;

/** Selection: invite sellers, and make the listing of one who said yes (DR-59). */
export function SelectionScreen(list: Props) {
  const [making, setMaking] = useState<Row | null>(null);
  return (
    <>
      <ResourceTable
        {...list}
        rowAction={inviteProperties}
        rowExtras={(row) =>
          row.meta?.prospect ? <RowButton icon="house" label="Make listing" off={!list.can.run && "you don't have this permission"} onClick={() => setMaking(row)} /> : null
        }
      />
      {making?.meta?.prospect && <MakeListingDialog row={making} prospectId={making.meta.prospect} onClose={() => setMaking(null)} />}
    </>
  );
}

function MakeListingDialog({ row, prospectId, onClose }: { row: Row; prospectId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const title = typeof row.cells.title === "string" ? row.cells.title : "this property";

  const make = () =>
    start(async () => {
      const r = await makeListingAction({ prospectId });
      toast(r.ok ? r.message : r.error);
      if (!r.ok) return;
      onClose();
      router.refresh();
    });

  return (
    <Modal
      title="Make their listing?"
      onClose={pending ? () => {} : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} onClick={make}>
            Make listing
          </Button>
        </>
      }
    >
      <p className="muted" style={{ margin: 0 }}>
        Only when the seller agreed to be listed. AI writes the listing from their ad “{title}”, its photos are copied, and it goes to the Review queue under the seller&apos;s account. This takes a few seconds.
      </p>
    </Modal>
  );
}
