import { after } from "next/server";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { sellerFormSchema } from "@/server/modules/forms/schema";
import { buildFromForm, submitSellerForm } from "@/server/modules/forms/seller";

/** Photos and the text are made after the answer is sent. */
export const maxDuration = 60;

// POST /api/forms/:token -> 201. The token from our WhatsApp message is the only key: no account, one submission.
export const POST = route<"public", typeof sellerFormSchema, undefined, { token: string }>({
  auth: "public",
  body: sellerFormSchema,
  limits: [{ key: "seller-form", limit: 20, windowSeconds: 3600 }],
  handler: async ({ params, body }) => {
    const prospectId = await submitSellerForm(params.token, body);
    after(() => buildFromForm(prospectId));
    return ok({ received: true }, 201);
  },
});
