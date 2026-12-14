"use client";

import { useState, type ComponentProps } from "react";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { approveUserAction, rejectUserAction, saveUserAction } from "./actions";
import { PermissionsDialog } from "./PermissionsDialog";

type Props = Omit<ComponentProps<typeof ResourceTable>, "save" | "review" | "rowExtras"> & { mayManagePermissions: boolean };

/** Users: the list engine plus the permissions key on every row (DR-47). */
export function UsersScreen({ mayManagePermissions, ...list }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <ResourceTable
        {...list}
        save={saveUserAction}
        review={{
          title: "Review account",
          decisions: [
            { label: "Reject", ask: "Why is it rejected? Only our team sees this.", run: rejectUserAction },
            { label: "Approve", run: approveUserAction },
          ],
        }}
        rowExtras={(row) => <RowButton icon="key" label="Permissions" off={row.locked ? "this is you" : !mayManagePermissions && "you don't have this permission"} onClick={() => setOpen(row.id)} />}
      />
      {open && <PermissionsDialog key={open} id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
