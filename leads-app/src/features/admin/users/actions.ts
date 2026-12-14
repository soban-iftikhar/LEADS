"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { approveUser, rejectUser, saveUser, saveUserPermissions, userPermissions, type UserPermissions } from "@/server/modules/admin/users";
import { decisionSchema, reasonSchema } from "@/features/admin/decision";
import { permissionsSchema, userIdSchema, userSchema } from "./schema";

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

export const approveUserAction = adminAction(decisionSchema, "users:approve", async ({ id }, actor) => {
  const name = await approveUser(actor, id);
  refreshAdminViews();
  return done(`${name} approved`);
});

export const rejectUserAction = adminAction(reasonSchema, "users:approve", async ({ id, note }, actor) => {
  const name = await rejectUser(actor, id, note);
  refreshAdminViews();
  return done(`${name} rejected`);
});

export const userPermissionsAction = adminAction<typeof userIdSchema, UserPermissions>(userIdSchema, "users:managePermissions", async ({ id }, actor) => done("", { data: await userPermissions(actor, id) }));

export const savePermissionsAction = adminAction(permissionsSchema, "users:managePermissions", async ({ id, grants }, actor) => {
  const name = await saveUserPermissions(actor, id, grants);
  refreshAdminViews();
  return done(`Permissions of ${name} saved`);
});
