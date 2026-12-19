"use server";

import { z } from "zod";
import { done, failed } from "@/lib/admin/action-result";
import { BULK_MAX } from "@/lib/admin/constants";
import { adminAction } from "@/server/modules/admin/action";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { logReply, markSent, REPLY_MAX } from "@/server/modules/admin/send-queue";

/** Mark sent: the person sent these from their own WhatsApp. */
export const markSentAction = adminAction(z.object({ ids: z.array(z.uuid()).min(1).max(BULK_MAX) }), "sendQueue:send", async ({ ids }, actor) => {
  const n = await markSent(actor, ids);
  refreshAdminViews();
  if (!n) return failed("Already sent, or it shouldn't go out any more. Reload the page.");
  return done(n === 1 ? "Marked sent" : `${n} messages marked sent`);
});

/** Log reply: what they answered on the phone; the AI reads it like any other reply. */
export const logReplyAction = adminAction(
  z.object({ id: z.uuid(), text: z.string().trim().min(1, "Paste what they replied").max(REPLY_MAX, "That's too long") }),
  "sendQueue:send",
  async ({ id, text }, actor) => {
    await logReply(actor, id, text);
    refreshAdminViews();
    return done("Reply logged. It's read in a moment; unsure ones go to Replies.");
  },
);
