import { setAuthCookies } from "@/server/auth/cookies";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { verifyBuyerPhone } from "@/server/modules/buyer/account";
import { otpVerifySchema } from "@/server/modules/buyer/schema";

// POST /api/buyer/verify { phone, otp, name? } -> { ok } + auth cookies (phone verified, signed in)
export const POST = route({
  auth: "public",
  audience: "buyer",
  body: otpVerifySchema,
  limits: [{ key: "buyer-verify", limit: 20, windowSeconds: 900 }],
  handler: async ({ request, ip, body }) => {
    const tokens = await verifyBuyerPhone(body.phone, body.otp, body.name, { userAgent: request.headers.get("user-agent"), ip });
    const res = ok({ ok: true });
    setAuthCookies(res, tokens);
    return res;
  },
});
