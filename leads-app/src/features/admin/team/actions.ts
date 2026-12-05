"use server";

import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { saveMember, type NewMemberSecrets } from "@/server/modules/admin/team";
import { memberSchema } from "./schema";

/** Add (returns the one-time password and authenticator link) or edit a member. */
export const saveMemberAction = adminAction(
  memberSchema,
  async (input, actor) => {
    const r = await saveMember(actor, input);
    refreshAdminViews();
    return done<NewMemberSecrets | undefined>(r.created ? "Member added" : "Member saved", { data: r.secrets });
  },
  (input) => (input.id ? "team:edit" : "team:create"),
);
