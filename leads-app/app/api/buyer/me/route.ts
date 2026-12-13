import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { buyerState } from "@/server/modules/buyer/account";

// GET /api/buyer/me -> { signedIn, verified, name, phoneMasked, saved[] } (works signed out too)
export const GET = route({
  auth: "public",
  audience: "buyer",
  handler: async ({ auth }) => ok(await buyerState(auth)),
});
