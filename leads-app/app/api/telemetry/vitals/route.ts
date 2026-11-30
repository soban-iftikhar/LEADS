import { z } from "zod";
import { noContent } from "@/server/http/response";
import { route } from "@/server/http/route";
import { recordVitals } from "@/server/modules/telemetry/service";

const sample = z.object({
  name: z.enum(["LCP", "INP", "CLS", "FCP", "TTFB"]),
  value: z.number().min(0).max(600_000),
  path: z.string().max(300),
  device: z.enum(["mobile", "desktop"]),
});

// POST /api/telemetry/vitals { vitals: [...] } -> 204. Sent with sendBeacon by components/telemetry.
export const POST = route({
  auth: "public",
  body: z.object({ vitals: z.array(sample).min(1).max(20) }),
  limits: [{ key: "telemetry", limit: 120, windowSeconds: 60 }],
  maxBodyBytes: 16 * 1024,
  handler: async ({ body }) => {
    await recordVitals(body.vitals);
    return noContent();
  },
});
