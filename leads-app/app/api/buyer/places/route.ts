import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { findPlaces } from "@/server/modules/buyer/nearby";
import { placesQuerySchema } from "@/server/modules/buyer/schema";

// GET /api/buyer/places?city=islamabad&q=<text> -> { places[] }, for "Search a place" on the map
export const GET = route({
  auth: "public",
  audience: "buyer",
  query: placesQuerySchema,
  limits: [{ key: "buyer-places", limit: 30, windowSeconds: 600 }],
  handler: async ({ query }) => ok({ places: await findPlaces(query.city, query.q) }),
});
