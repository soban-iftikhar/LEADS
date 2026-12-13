import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { requestVisit } from "@/server/modules/buyer/account";
import { visitSchema } from "@/server/modules/buyer/schema";

// POST /api/buyer/visits { listingId, day, slot, note? } -> { ok }
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: visitSchema,
  limits: [{ key: "buyer-visit", limit: 20, windowSeconds: 3600 }],
  handler: async ({ auth, body }) => ok(await requestVisit(auth, body)),
});
