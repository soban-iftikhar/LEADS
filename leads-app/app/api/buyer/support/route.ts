import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { supportSchema } from "@/server/modules/buyer/schema";
import { createSupportRequest } from "@/server/modules/buyer/support";

// POST /api/buyer/support { kind: MESSAGE | COMPLAINT, ... } -> { ref }
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: supportSchema,
  limits: [{ key: "buyer-support", limit: 8, windowSeconds: 3600 }],
  handler: async ({ auth, body }) => ok(await createSupportRequest(body, auth?.user.id ?? null), 201),
});
