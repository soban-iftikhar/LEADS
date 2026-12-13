import { limit } from "@/server/http/rate-limit";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { startBuyerPhone } from "@/server/modules/buyer/account";
import { otpStartSchema } from "@/server/modules/buyer/schema";

// POST /api/buyer/otp { phone } -> WhatsApp code sent; { phoneMasked, retryAfterSec }
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: otpStartSchema,
  limits: [{ key: "buyer-otp", limit: 10, windowSeconds: 3600 }],
  handler: async ({ body }) => {
    await limit(`buyer-otp:phone:${body.phone}`, 5, 3600);
    return ok(await startBuyerPhone(body.phone));
  },
});
