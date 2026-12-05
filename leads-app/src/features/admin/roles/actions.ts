"use server";

import { z } from "zod";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { archiveRole, saveRole } from "@/server/modules/admin/team";

const roleSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Role name is needed").max(40),
  description: z.string().trim().max(160),
  permissions: z.array(z.string().max(40)).max(200),
});

export const saveRoleAction = adminAction(
  roleSchema,
  async (input, actor) => {
    const r = await saveRole(actor, input);
    refreshAdminViews();
    return done<{ id: string }>(r.created ? "Role added" : "Role saved", { data: { id: r.id } });
  },
  (input) => (input.id ? "team:edit" : "team:create"),
);

export const archiveRoleAction = adminAction(
  z.object({ id: z.uuid() }),
  async ({ id }, actor) => {
    await archiveRole(actor, id);
    refreshAdminViews();
    return done("Role removed");
  },
  "team:delete",
);
