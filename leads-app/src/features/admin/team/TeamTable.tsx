"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { ListParams, ListResult, Option, ResourceConfig } from "@/lib/admin/resource";
import type { NewMemberSecrets } from "./schema";
import { ResourceTable } from "../resource-table/ResourceTable";
import "../website/website.css";
import { saveMemberAction } from "./actions";

type Props = { config: ResourceConfig; result: ListResult; params: ListParams; roles: Option[] };

const isSecrets = (d: unknown): d is NewMemberSecrets => !!d && typeof d === "object" && "password" in d && "totpUri" in d;

/** The team list; after adding a member, shows their one-time password and authenticator link once. */
export function TeamTable({ config, result, params, roles }: Props) {
  const [secrets, setSecrets] = useState<NewMemberSecrets | null>(null);
  return (
    <>
      <ResourceTable
        config={config}
        result={result}
        params={params}
        options={{ roleId: roles }}
        save={(input) => saveMemberAction({ ...input })}
        onSaved={(d) => isSecrets(d) && setSecrets(d)}
      />
      {secrets && (
        <Modal title="Send these to the new member" onClose={() => setSecrets(null)} footer={<Button variant="primary" onClick={() => setSecrets(null)}>I&apos;ve sent them</Button>}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ margin: 0 }}>They are shown only now. Send them privately; the member should change the password after signing in.</p>
            <div>
              <b>Email</b>
              <div className="secret">{secrets.email}</div>
            </div>
            <div>
              <b>One-time password</b>
              <div className="secret">{secrets.password}</div>
            </div>
            <div>
              <b>Authenticator setup</b> (open on the phone, or paste into Google Authenticator / Authy)
              <div className="secret">{secrets.totpUri}</div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
