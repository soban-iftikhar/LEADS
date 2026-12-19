"use server";

import { z } from "zod";
import { adminResource, filterStats } from "@/features/admin/registry";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import type { ListAbilities, RecordDetails, ResourceConfig, Stat } from "@/lib/admin/resource";
import { notFound } from "@/server/http/errors";
import { adminAction } from "@/server/modules/admin/action";
import { archiveRecords, unarchiveRecords } from "@/server/modules/admin/records";
import { refreshAdminViews } from "@/server/modules/admin/refresh";

// What every list can do with its rows. Which lists, and with which permission, comes from the registry.

const resource = z.string().min(1).max(40);
const selection = z.object({ resource, ids: z.array(z.uuid()).min(1).max(BULK_MAX) });
const one = z.object({ resource, id: z.uuid() });

/** A list without a permission for something doesn't have that button, so the request is a 404. */
const permOf = (config: ResourceConfig, what: keyof ListAbilities) => {
  const p = config.perms[what];
  if (!p) throw notFound();
  return p;
};

/** Hidden and restorable from the Deleted tab, or gone for good when the list works that way. */
export const deleteRecords = adminAction(selection, (i) => permOf(adminResource(i.resource).config, "delete"), async (i, actor) => {
  const { config, model, remove } = adminResource(i.resource);
  const n = model ? await archiveRecords(actor, model, i.ids, config.noun) : remove ? await remove(actor, i.ids) : 0;
  refreshAdminViews();
  return n ? done(n === 1 ? "Deleted" : `${n} deleted`, { undo: !!model }) : failed("Already deleted.");
});

export const restoreRecords = adminAction(selection, (i) => permOf(adminResource(i.resource).config, "delete"), async (i, actor) => {
  const { config, model } = adminResource(i.resource);
  const n = model ? await unarchiveRecords(actor, model, i.ids, config.noun) : 0;
  refreshAdminViews();
  return n ? done(n === 1 ? "Restored" : `${n} restored`) : failed("Already restored.");
});

/** The on/off dropdown in the Status column. */
export const toggleRecords = adminAction(selection.extend({ on: z.boolean() }), (i) => permOf(adminResource(i.resource).config, "toggle"), async (i, actor) => {
  const { config, toggle } = adminResource(i.resource);
  const n = toggle ? await toggle(actor, i.ids, i.on) : 0;
  refreshAdminViews();
  return n ? done(`Set to ${(i.on ? config.toggle?.on : config.toggle?.off) ?? "saved"}`, { undo: true }) : failed("Nothing changed. Reload the page and try again.");
});

/** The status dropdown of lists whose records move through more than on and off. */
export const moveRecord = adminAction(z.object({ resource, id: z.uuid(), to: z.string().min(1).max(30), note: z.string().trim().max(300).default("") }), (i) => permOf(adminResource(i.resource).config, "move"), async (i, actor) => {
  const { move } = adminResource(i.resource);
  if (!move) throw notFound();
  const message = await move(actor, i.id, i.to, i.note);
  refreshAdminViews();
  return done(message);
});

/** The parts of View that have no column: long text, photos, links. */
export const recordDetailsAction = adminAction<typeof one, RecordDetails>(one, (i) => adminResource(i.resource).view, async (i) => done("", { data: (await adminResource(i.resource).details?.(i.id)) ?? {} }));

/** The numbers per filter choice, counted only when "More stats" is opened. */
export const filterStatsAction = adminAction<z.ZodObject<{ resource: typeof resource }>, Stat[]>(z.object({ resource }), (i) => adminResource(i.resource).view, async (i) => done("", { data: await filterStats(i.resource) }));
