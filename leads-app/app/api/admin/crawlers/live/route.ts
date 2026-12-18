import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { liveCrawl } from "@/server/modules/admin/crawl-live";

// GET /api/admin/crawlers/live -> the latest crawl, its counters so far and the newest ads it saved
export const GET = route({ auth: "crawl:view", handler: async () => ok(await liveCrawl()) });
