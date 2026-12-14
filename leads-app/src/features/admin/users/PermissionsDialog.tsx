"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { ACTION_LABELS, can, KIND_LABEL, MODULE_KEYS, MODULES, type Action, type Grants, type Module } from "@/lib/access/modules";
import { useLoaded } from "@/lib/hooks/useLoaded";
import type { UserPermissions } from "@/server/modules/admin/users";
import { savePermissionsAction, userPermissionsAction } from "./actions";
import "./users.css";

const TITLE = "Permissions";

/** One user's access: a switch per module, and under it a switch per action (DR-47, DR-53). */
export function PermissionsDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useLoaded(() => userPermissionsAction({ id }));
  if (data) return <Editor user={data} onClose={onClose} />;
  return (
    <Modal wide title={TITLE} onClose={onClose}>
      {error ? <p role="alert">{error}</p> : <p className="muted">Loading…</p>}
    </Modal>
  );
}

const same = (a: Grants, b: Grants) => MODULE_KEYS.every((m) => MODULES[m].actions.every((x) => can(a, m, x) === can(b, m, x)));

function Editor({ user, onClose }: { user: UserPermissions; onClose: () => void }) {
  const toast = useToast();
  const [grants, setGrants] = useState<Grants>(user.grants);
  const [pending, start] = useTransition();

  /** Changes only what the person editing holds themselves; the server checks the same. */
  const put = (g: Grants, m: Module, actions: readonly Action[], on: boolean): Grants => {
    const now = new Set(g[m] ?? []);
    for (const a of actions.filter((x) => can(user.mine, m, x))) {
      if (on) now.add(a);
      else now.delete(a);
    }
    const next = { ...g, [m]: MODULES[m].actions.filter((a) => now.has(a)) };
    if (!now.size) delete next[m];
    return next;
  };
  // a module is on when it can be viewed; turning it off takes its actions along
  const setModule = (m: Module, on: boolean) => setGrants((g) => put(g, m, on ? ["view"] : MODULES[m].actions, on));
  const setAction = (m: Module, a: Action, on: boolean) => (a === "view" && !on ? setModule(m, false) : setGrants((g) => put(g, m, [a], on)));
  const everything = MODULE_KEYS.every((m) => MODULES[m].actions.every((a) => can(grants, m, a) || !can(user.mine, m, a)));
  const setAll = (on: boolean) => setGrants((g) => MODULE_KEYS.reduce((acc, m) => put(acc, m, MODULES[m].actions, on), g));

  const save = () =>
    start(async () => {
      const r = await savePermissionsAction({ id: user.id, grants });
      toast(r.ok ? r.message : r.error);
      if (r.ok) onClose();
    });

  return (
    <Modal
      wide
      title={TITLE}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} loading={pending} disabled={same(grants, user.grants)}>
            Save permissions
          </Button>
        </>
      }
    >
      <div className="perm-u">
        <div>
          <b>{user.name}</b>
          <small>{user.email}</small>
        </div>
        <span className="pill neutral">{KIND_LABEL[user.kind]}</span>
      </div>
      <div className="perm-all">
        <p>Turn a module or an action on to allow it for this user, or off to take it away.</p>
        <label>
          <Switch checked={everything} onChange={setAll} label="All permissions" />
          All permissions
        </label>
      </div>
      {MODULE_KEYS.map((m) => {
        const on = can(grants, m, "view");
        const { label, actions } = MODULES[m];
        return (
          <section key={m} className="perm-m" aria-label={label}>
            <h3>
              <Switch checked={on} onChange={(v) => setModule(m, v)} label={label} disabled={!can(user.mine, m, "view")} />
              {label}
            </h3>
            <div>
              {actions.map((a) => (
                <label key={a} className={on ? undefined : "off"}>
                  <Switch checked={can(grants, m, a)} onChange={(v) => setAction(m, a, v)} label={`${label}: ${ACTION_LABELS[a]}`} disabled={!on || !can(user.mine, m, a)} />
                  {ACTION_LABELS[a]}
                </label>
              ))}
            </div>
          </section>
        );
      })}
    </Modal>
  );
}
