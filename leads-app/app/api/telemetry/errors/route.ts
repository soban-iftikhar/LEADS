import { z } from "zod";
import { noContent } from "@/server/http/response";
import { route } from "@/server/http/route";
import { recordErrors } from "@/server/modules/telemetry/service";

const report = z.object({ message: z.string().min(1).max(1000), stack: z.string().max(8000).optional(), path: z.string().max(300) });

// POST /api/telemetry/errors { errors: [...] } -> 204. Grouped by fingerprint for Site health.
export const POST = route({
  auth: "public",
  body: z.object({ errors: z.array(report).min(1).max(10) }),
  limits: [{ key: "telemetry", limit: 120, windowSeconds: 60 }],
  maxBodyBytes: 64 * 1024,
  handler: async ({ body }) => {
    await recordErrors(body.errors);
    return noContent();
  },
});
