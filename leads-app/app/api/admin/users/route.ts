import { z } from "zod";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { listUsers } from "@/server/modules/admin/service";

// GET /api/admin/users?q&kind&status&cursor -> { items, nextCursor }
export const GET = route({
  auth: "users:view",
  query: z.object({
    q: z.string().trim().max(100).optional(),
    kind: z.enum(["BUYER", "OWNER", "AGENT", "AGENCY", "STAFF"]).optional(),
    status: z.enum(["ACTIVE", "PENDING_APPROVAL", "SUSPENDED", "DELETED"]).optional(),
    cursor: z.uuid().optional(),
  }),
  handler: async ({ query }) => ok(await listUsers(query)),
});
