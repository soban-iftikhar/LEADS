import { z } from "zod";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { answerQuestion } from "@/server/modules/admin/assistant";

// POST /api/admin/assistant/chat { message } -> { text, href?, linkLabel? } (admins only)
export const POST = route({
  auth: "admin:access",
  body: z.object({ message: z.string().trim().min(1).max(500) }),
  limits: [{ key: "admin-assistant", limit: 60, windowSeconds: 60 }],
  handler: async ({ body }) => ok(await answerQuestion(body.message)),
});
