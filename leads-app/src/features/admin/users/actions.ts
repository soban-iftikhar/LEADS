"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { approveUser, rejectUser, saveUser, saveUserPermissions, toggleUsers, userDetails, userPermissions, type UserDetails, type UserPermissions } from "@/server/modules/admin/users";
import { permissionsSchema, rejectSchema, userIdSchema, userSchema } from "./schema";

export const saveUserAction = adminAction(userSchema, (i) => (i.id ? "users:update" : "users:create"), async (input, actor) => {
  const login = await saveUser(actor, input);
  refreshAdminViews();
  if (!login) return done("Saved");
  return done("User added", {
    reveal: {
      title: `Login for ${login.email}`,
      note: "Shown once. Send it to them privately and ask them to change the password after they log in.",
      lines: [
        { label: "Log in at", value: login.loginUrl },
        { label: "One-time password", value: login.password },
        ...(login.authenticator ? [{ label: "Authenticator link (scan as a QR code or paste the secret)", value: login.authenticator }] : []),
      ],
    },
  });
});

/** Disable / Enable. Undo runs it again. */
export const toggleUsersAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "users:update", async ({ ids }, actor) => {
  const r = await toggleUsers(actor, ids);
  refreshAdminViews();
  if (!r.off && !r.on) return failed("We couldn't find that user.");
  return done(r.off && !r.on ? "User disabled" : r.on && !r.off ? "User enabled" : "Users updated", { undo: true });
});

export const userDetailsAction = adminAction<typeof userIdSchema, UserDetails>(userIdSchema, "users:view", async ({ id }) => done("", { data: await userDetails(id) }));

export const approveUserAction = adminAction(userIdSchema, "users:approve", async ({ id }, actor) => {
  const name = await approveUser(actor, id);
  refreshAdminViews();
  return done(`${name} approved`);
});

export const rejectUserAction = adminAction(rejectSchema, "users:approve", async ({ id, reason }, actor) => {
  const name = await rejectUser(actor, id, reason);
  refreshAdminViews();
  return done(`${name} rejected`);
});

export const userPermissionsAction = adminAction<typeof userIdSchema, UserPermissions>(userIdSchema, "users:managePermissions", async ({ id }, actor) => done("", { data: await userPermissions(actor, id) }));

export const savePermissionsAction = adminAction(permissionsSchema, "users:managePermissions", async ({ id, grants }, actor) => {
  const name = await saveUserPermissions(actor, id, grants);
  refreshAdminViews();
  return done(`Permissions of ${name} saved`);
});
