"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/icons";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import type { ListParams, ListResult, ResourceConfig } from "@/lib/admin/resource";
import { saveUserAction, toggleUsersAction } from "./actions";
import { PermissionsDialog } from "./PermissionsDialog";
import { UserDialog } from "./UserDialog";
import "./users.css";

type Props = { config: ResourceConfig; result: ListResult; params: ListParams; kpis: ReactNode; mayApprove: boolean; mayManagePermissions: boolean };
type Open = { what: "details" | "permissions"; id: string; name: string };

/** Users: the list engine plus view, permissions and email on every row (DR-47). */
export function UsersScreen({ config, result, params, kpis, mayApprove, mayManagePermissions }: Props) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <ResourceTable
        config={config}
        result={result}
        params={params}
        kpis={kpis}
        rowAction={toggleUsersAction}
        save={saveUserAction}
        rowExtras={(row) => {
          const { name = "", email = "", status, me } = row.meta ?? {};
          const details = () => setOpen({ what: "details", id: row.id, name });
          return (
            <>
              {status === "PENDING_APPROVAL" && mayApprove ? (
                <button className="btn xs m" type="button" onClick={details}>
                  Review
                </button>
              ) : (
                <RowIcon icon="eye" label="View" onClick={details} />
              )}
              {mayManagePermissions && !me && <RowIcon icon="key" label="Permissions" onClick={() => setOpen({ what: "permissions", id: row.id, name })} />}
              {!me && (
                <a className="ib sm ghost" href={`mailto:${email}`} aria-label="Email" title="Email">
                  <Icon name="mail" size={16} strokeWidth={1.9} />
                </a>
              )}
            </>
          );
        }}
      />
      {open?.what === "details" && <UserDialog id={open.id} name={open.name} mayApprove={mayApprove} onClose={close} />}
      {open?.what === "permissions" && <PermissionsDialog id={open.id} name={open.name} onClose={close} />}
    </>
  );
}

function RowIcon({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button className="ib sm ghost" type="button" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={16} strokeWidth={1.9} />
    </button>
  );
}
