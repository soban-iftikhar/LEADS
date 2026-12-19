import { z } from "zod";
import { CHAT_AREAS, CHAT_LIMITS, CHAT_TOPICS } from "@/lib/chatbot";
import { route } from "@/server/http/route";
import { fail } from "@/server/http/response";
import { chatStream } from "@/server/modules/chatbot/service";

// POST /api/chatbot { area, topic?, messages: [{ role, text }] } -> streamed plain text.
// Public (visitors ask before they sign up), so it is limited per IP. The prompt is fixed on the server.
const turn = z.object({ role: z.enum(["user", "model"]), text: z.string().trim().min(1).max(CHAT_LIMITS.messageChars) });

export const POST = route({
  auth: "public",
  body: z.object({ area: z.enum(CHAT_AREAS), topic: z.enum(CHAT_TOPICS).optional(), messages: z.array(turn).min(1).max(CHAT_LIMITS.historyMessages * 2) }),
  limits: [
    { key: "chatbot-min", limit: 10, windowSeconds: 60 },
    { key: "chatbot-day", limit: 120, windowSeconds: 86_400 },
  ],
  handler: async ({ body }) => {
    const turns = body.messages.slice(-CHAT_LIMITS.historyMessages);
    if (turns[turns.length - 1].role !== "user") return fail("Ask a question first.", 400);
    const stream = await chatStream(body.area, turns, body.topic);
    if (!stream) return fail("The assistant is not available right now.", 503);
    const enc = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          try {
            for await (const part of stream) controller.enqueue(enc.encode(part));
          } catch {
            /* the client keeps what arrived */
          }
          controller.close();
        },
      }),
      { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } },
    );
  },
});
