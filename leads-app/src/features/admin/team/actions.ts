"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveTeamMember, toggleTeam } from "@/server/modules/admin/team";
import { teamSchema } from "./schema";

export const saveTeamAction = adminAction(teamSchema, (i) => (i.id ? "users:update" : "users:create"), async (input, actor) => {
  if (!input.id && !input.email) return failed("Please check the highlighted fields.", { email: "Email is needed" });
  const invite = await saveTeamMember(actor, input);
  refreshAdminViews();
  if (!invite) return done("Saved");
  return done("Invite created", {
    reveal: {
      title: `Sign-in details for ${invite.email}`,
      note: "Shown once. Send them privately; they add the authenticator link to their app, sign in at /admin/login and change the password.",
      lines: [
        { label: "One-time password", value: invite.password },
        { label: "Authenticator link (scan as a QR code or paste the secret)", value: invite.authenticator },
      ],
    },
  });
});

/** Deactivate / Reactivate. Undo runs it again. */
export const toggleTeamAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "users:update", async ({ ids }, actor) => {
  const r = await toggleTeam(actor, ids);
  refreshAdminViews();
  if (!r.off && !r.on) return failed("We couldn't find that person.");
  return done(r.off && !r.on ? "Deactivated" : r.on && !r.off ? "Reactivated" : "Team updated", { undo: true });
});
