"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/Switch";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/ui/Toast";
import { ACTION_LABELS, allowedActions, can, defaultGrants, GROUPS, MODULE_KEYS, MODULES, type Action, type Grants, type Module } from "@/lib/access/modules";
import type { UserPermissions } from "@/server/modules/admin/users";
import { savePermissionsAction, userPermissionsAction } from "./actions";
import { useLoaded } from "@/lib/hooks/useLoaded";

/** One user's access: a switch per module, then the actions inside it (DR-47). */
export function PermissionsDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const { data, error } = useLoaded(() => userPermissionsAction({ id }));
  if (data) return <Editor user={data} onClose={onClose} />;
  return (
    <Modal title={`Permissions · ${name}`} onClose={onClose}>
      {error ? <p role="alert">{error}</p> : <p className="u-wait">Loading…</p>}
    </Modal>
  );
}

function Editor({ user, onClose }: { user: UserPermissions; onClose: () => void }) {
  const toast = useToast();
  const [grants, setGrants] = useState<Grants>(user.grants);
  const [pending, start] = useTransition();

  const put = (m: Module, actions: Action[]) =>
    setGrants((g) => {
      const next = { ...g, [m]: actions };
      if (!actions.length) delete next[m];
      return next;
    });
  const toggle = (m: Module, a: Action) => put(m, can(grants, m, a) ? (grants[m] ?? []).filter((x) => x !== a) : [...(grants[m] ?? []), a]);

  const save = () =>
    start(async () => {
      const r = await savePermissionsAction({ id: user.id, grants });
      toast(r.ok ? r.message : r.error);
      if (r.ok) onClose();
    });

  return (
    <Modal
      title={`Permissions · ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={() => setGrants(defaultGrants(user.kind))}>
            Reset to default
          </Button>
          <Button variant="primary" onClick={save} loading={pending}>
            Save
          </Button>
        </>
      }
    >
      <p className="u-lead">Switch on the screens they can open, then pick what they can do there. Changes apply right away.</p>
      {GROUPS.map((group) => {
        const modules = MODULE_KEYS.filter((m) => MODULES[m].group === group && allowedActions(user.kind, m).length > 0);
        if (!modules.length) return null;
        return (
          <section key={group} className="u-group" aria-label={group}>
            <h3>{group}</h3>
            {modules.map((m) => {
              const on = can(grants, m, "view");
              const extra = allowedActions(user.kind, m).filter((a) => a !== "view");
              const locked = !can(user.mine, m, "view");
              return (
                <div key={m} className={cx("u-mod", on && "on")}>
                  <div className="u-mod-h">
                    <span>
                      <b>{MODULES[m].label}</b>
                      <small>{locked ? "You don't have this yourself, so you can't change it" : MODULES[m].hint}</small>
                    </span>
                    <Switch checked={on} onChange={(next) => put(m, next ? ["view"] : [])} label={MODULES[m].label} disabled={locked} />
                  </div>
                  {on && extra.length > 0 && (
                    <div className="u-acts">
                      {extra.map((a) => (
                        <label key={a}>
                          <input className="cbx" type="checkbox" checked={can(grants, m, a)} onChange={() => toggle(m, a)} disabled={!can(user.mine, m, a)} />
                          {ACTION_LABELS[a]}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </Modal>
  );
}
