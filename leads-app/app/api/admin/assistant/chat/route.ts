import { z } from "zod";
import { forbidden } from "@/server/http/errors";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { answerQuestion } from "@/server/modules/admin/assistant";

// POST /api/admin/assistant/chat { message } -> { text, href?, linkLabel? } (staff only: it answers
// from every customer's data)
export const POST = route({
  auth: "overview:view",
  body: z.object({ message: z.string().trim().min(1).max(500) }),
  limits: [{ key: "admin-assistant", limit: 60, windowSeconds: 60 }],
  handler: async ({ body, auth }) => {
    if (auth.user.kind !== "STAFF") throw forbidden();
    return ok(await answerQuestion(body.message));
  },
});
