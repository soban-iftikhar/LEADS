"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, TextInput } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { ACTIONS, MODULES, normalizeGrants, type AdminPermission } from "@/lib/admin/access";
import type { RoleView } from "@/server/modules/admin/team";
import "../website/website.css";
import { archiveRoleAction, saveRoleAction } from "./actions";

type Props = {
  roles: RoleView[];
  /** What the signed-in member may do here, and which grants they hold (they can only give those). */
  can: { create: boolean; edit: boolean; remove: boolean };
  mine: "all" | string[];
};

type Draft = { id?: string; name: string; description: string; permissions: Set<string> };

const ACTION_LABEL: Record<(typeof ACTIONS)[number], string> = { view: "View", create: "Add", edit: "Edit", delete: "Remove" };

const draftOf = (r?: RoleView): Draft => ({ id: r?.id, name: r?.name ?? "", description: r?.description ?? "", permissions: new Set(r?.permissions ?? []) });

/** Roles on the left; the selected role's rights as a module x action grid on the right. */
export function RolesScreen({ roles, can, mine }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<string | "new">(roles.find((r) => !r.system)?.id ?? roles[0]?.id ?? "new");
  const role = roles.find((r) => r.id === selected);
  const [draft, setDraft] = useState<Draft>(() => draftOf(role));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [askRemove, setAskRemove] = useState(false);
  const mineSet = useMemo(() => (mine === "all" ? null : new Set(mine)), [mine]);

  const locked = role?.system ?? false;
  const editable = !locked && (selected === "new" ? can.create : can.edit);
  const holds = (p: string) => !mineSet || mineSet.has(p);

  const pick = (id: string | "new") => {
    setSelected(id);
    setDraft(draftOf(id === "new" ? undefined : roles.find((r) => r.id === id)));
    setErrors({});
  };

  const toggle = (p: AdminPermission, on: boolean) =>
    setDraft((d) => {
      const next = new Set(d.permissions);
      if (on) next.add(p);
      else next.delete(p);
      // taking away "view" takes away the rest of the module; giving anything gives "view"
      if (!on && p.endsWith(":view")) for (const a of ACTIONS) next.delete(`${p.split(":")[0]}:${a}`);
      return { ...d, permissions: new Set(normalizeGrants([...next])) };
    });

  const save = () =>
    start(async () => {
      const r = await saveRoleAction({ id: draft.id, name: draft.name, description: draft.description, permissions: [...draft.permissions] });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast(r.error);
        return;
      }
      toast(r.message);
      setErrors({});
      if (r.data?.id) setSelected(r.data.id);
      router.refresh();
    });

  const remove = () =>
    start(async () => {
      if (!draft.id) return;
      const r = await archiveRoleAction({ id: draft.id });
      setAskRemove(false);
      toast(r.ok ? r.message : r.error);
      if (r.ok) {
        pick(roles.find((x) => x.id !== draft.id)?.id ?? "new");
        router.refresh();
      }
    });

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        sub="A role decides which screens a team member sees and what they can change there."
        actions={can.create ? <Button variant="primary" icon="plus" onClick={() => pick("new")}>New role</Button> : undefined}
      />
      <div className="rm-layout">
        <nav className="rm-list" aria-label="Roles">
          {roles.map((r) => (
            <button key={r.id} type="button" aria-current={r.id === selected} onClick={() => pick(r.id)}>
              <span>
                <b>{r.name}</b>
                <br />
                <small>{r.system ? "Everything" : `${r.permissions.length} rights`}</small>
              </span>
              <small>{r.members} {r.members === 1 ? "member" : "members"}</small>
            </button>
          ))}
          {selected === "new" && (
            <button type="button" aria-current>
              <b>New role</b>
            </button>
          )}
        </nav>

        <section className="card wf">
          <div className="ch">
            <h2>{selected === "new" ? "New role" : draft.name || "Role"}</h2>
            <span className="m">{locked ? "Super Admin always has every right. It can't be changed or removed." : "Rights you don't have yourself are greyed out."}</span>
          </div>
          <div className="cb">
            <div className="wf-row">
              <Field label="Role name" error={errors.name}>
                <TextInput value={draft.name} maxLength={40} disabled={!editable} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="What it's for" hint="Optional, e.g. 'Writes website pages'" error={errors.description}>
                <TextInput value={draft.description} maxLength={160} disabled={!editable} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </Field>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="rm-grid">
                <thead>
                  <tr>
                    <th scope="col">Screen</th>
                    {ACTIONS.map((a) => (
                      <th key={a} scope="col">{ACTION_LABEL[a]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MODULES.map((m) => (
                    <tr key={m.key}>
                      <th scope="row">
                        {m.label}
                        <small>{m.hint}</small>
                      </th>
                      {ACTIONS.map((a) => {
                        const p = `${m.key}:${a}` as AdminPermission;
                        if (!(m.actions as readonly string[]).includes(a)) return <td key={a} aria-label="Not applicable">–</td>;
                        const on = locked || draft.permissions.has(p);
                        return (
                          <td key={a}>
                            <input
                              type="checkbox"
                              aria-label={`${m.label}: ${ACTION_LABEL[a]}`}
                              checked={on}
                              disabled={!editable || pending || !holds(p)}
                              onChange={(e) => toggle(p, e.target.checked)}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editable && (
              <div className="wf-bar">
                {draft.id && can.remove && (
                  <Button variant="danger" onClick={() => setAskRemove(true)} disabled={pending}>
                    Remove role
                  </Button>
                )}
                <Button variant="primary" onClick={save} loading={pending}>
                  Save role
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
      {askRemove && (
        <ConfirmDialog
          title={`Remove ${draft.name}?`}
          text="Only a role nobody has can be removed. Members keep working with their own roles."
          confirmLabel="Remove role"
          busy={pending}
          onConfirm={remove}
          onCancel={() => setAskRemove(false)}
        />
      )}
    </>
  );
}
