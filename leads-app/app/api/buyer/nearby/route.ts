import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { nearbyPlaces } from "@/server/modules/buyer/nearby";
import { nearbyQuerySchema } from "@/server/modules/buyer/schema";

// GET /api/buyer/nearby?listing=<id>&cat=masjids | &q=<text> -> { label, places[] } (nearest first)
export const GET = route({
  auth: "public",
  audience: "buyer",
  query: nearbyQuerySchema,
  limits: [{ key: "buyer-nearby", limit: 60, windowSeconds: 600 }],
  // the same for every visitor; the CDN answers repeat questions without reaching the server
  sharedCacheSeconds: 86_400,
  handler: async ({ query }) => ok(await nearbyPlaces(query.listing, query)),
});
