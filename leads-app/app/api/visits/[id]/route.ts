import { z } from "zod";
import { isUuid } from "@/lib/ids";
import { notFound } from "@/server/http/errors";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { decideVisit } from "@/server/modules/visits/service";

// PATCH /api/visits/:id { status: CONFIRMED | CANCELLED } -> { status }; 404 for another seller's visit
export const PATCH = route({
  auth: "listings:update",
  body: z.object({ status: z.enum(["CONFIRMED", "CANCELLED"]) }),
  handler: async ({ auth, body, params }) => {
    const id = String(params.id);
    if (!isUuid(id)) throw notFound();
    return ok(await decideVisit(auth.user.id, id, body.status));
  },
});
