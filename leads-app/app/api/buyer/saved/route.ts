import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { setSaved } from "@/server/modules/buyer/account";
import { savedSchema } from "@/server/modules/buyer/schema";

// POST /api/buyer/saved { listingId, saved } -> { saved[] }; 401 { requiresPhone } until the phone is verified
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: savedSchema,
  limits: [{ key: "buyer-saved", limit: 120, windowSeconds: 600 }],
  handler: async ({ auth, body }) => ok(await setSaved(auth, body.listingId, body.saved)),
});
