"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Row } from "@/lib/admin/resource";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { inviteProperties, makeListingAction, sendFormAction } from "./actions";

type Props = Omit<ComponentProps<typeof ResourceTable>, "review" | "rowAction" | "rowExtras">;

const NO_RIGHT = "you don't have this permission";

/** Selection: invite sellers, then send one who said yes our form (DR-63) or make their listing at once (DR-59). */
export function SelectionScreen(list: Props) {
  const [asking, setAsking] = useState<{ row: Row; what: "form" | "listing" } | null>(null);
  return (
    <>
      <ResourceTable
        {...list}
        rowAction={inviteProperties}
        rowExtras={(row) =>
          row.meta?.prospect ? (
            <>
              <RowButton icon="doc" label="Send form" off={!list.can.run && NO_RIGHT} onClick={() => setAsking({ row, what: "form" })} />
              <RowButton icon="house" label="Make listing" off={!list.can.run && NO_RIGHT} onClick={() => setAsking({ row, what: "listing" })} />
            </>
          ) : null
        }
      />
      {asking?.row.meta?.prospect && <SellerDialog row={asking.row} what={asking.what} prospectId={asking.row.meta.prospect} onClose={() => setAsking(null)} />}
    </>
  );
}

const ASK = {
  form: {
    title: "Send them the form?",
    button: "Send form",
    text: (ad: string) => `The seller of “${ad}” gets a WhatsApp link to a short form with what their ad left out, like beds or parking. When they send it, their listing is made and goes to the Review queue.`,
    run: sendFormAction,
  },
  listing: {
    title: "Make their listing?",
    button: "Make listing",
    text: (ad: string) => `Only when the seller agreed to be listed. AI writes the listing from their ad “${ad}”, its photos are copied, and it goes to the Review queue under the seller's account. This takes a few seconds.`,
    run: makeListingAction,
  },
};

function SellerDialog({ row, what, prospectId, onClose }: { row: Row; what: keyof typeof ASK; prospectId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const ask = ASK[what];
  const title = typeof row.cells.title === "string" ? row.cells.title : "this property";

  const go = () =>
    start(async () => {
      const r = await ask.run({ prospectId });
      toast(r.ok ? r.message : r.error);
      if (!r.ok) return;
      onClose();
      router.refresh();
    });

  return (
    <Modal
      title={ask.title}
      onClose={pending ? () => {} : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} onClick={go}>
            {ask.button}
          </Button>
        </>
      }
    >
      <p className="muted" style={{ margin: 0 }}>
        {ask.text(title)}
      </p>
    </Modal>
  );
}
