import { limit } from "@/server/http/rate-limit";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { revealContact } from "@/server/modules/buyer/account";
import { contactSchema } from "@/server/modules/buyer/schema";

// POST /api/buyer/contact { listingId, kind } -> { phone, phoneLocal, whatsapp, email }
// Seller details leave the server only here, after the session and its verified phone are checked.
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: contactSchema,
  limits: [{ key: "buyer-contact", limit: 60, windowSeconds: 3600 }],
  handler: async ({ auth, body }) => {
    if (auth) await limit(`buyer-contact:user:${auth.user.id}`, 40, 86_400);
    return ok(await revealContact(auth, body.listingId, body.kind));
  },
});
