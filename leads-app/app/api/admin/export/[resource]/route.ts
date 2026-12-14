import type { Permission } from "@/lib/access/modules";
import { actorOf, assertCan } from "@/server/access";
import { notFound } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { cellText, csvLine } from "@/lib/admin/csv";
import { EXPORT_BATCH } from "@/lib/admin/constants";
import { parseListParams, type ListFn, type ResourceConfig } from "@/lib/admin/resource";
import { activityConfig } from "@/features/admin/activity/config";
import { getActivity } from "@/features/admin/activity/queries";
import { apiKeysConfig } from "@/features/admin/api-keys/config";
import { getApiKeys } from "@/features/admin/api-keys/queries";
import { areasConfig } from "@/features/admin/areas/config";
import { getAreas } from "@/features/admin/areas/queries";
import { buyersConfig, supportConfig, visitsConfig } from "@/features/admin/buyers/config";
import { listBuyers, listBuyerVisits, listSupport } from "@/server/modules/admin/buyers";
import { campaignsConfig } from "@/features/admin/campaigns/config";
import { getCampaigns } from "@/features/admin/campaigns/queries";
import { contactsConfig } from "@/features/admin/contacts/config";
import { getContacts } from "@/features/admin/contacts/queries";
import { leadsConfig } from "@/features/admin/leads/config";
import { getLeads } from "@/features/admin/leads/queries";
import { ordersConfig } from "@/features/admin/orders/config";
import { getOrders } from "@/features/admin/orders/queries";
import { packagesConfig } from "@/features/admin/packages/config";
import { getPackages } from "@/features/admin/packages/queries";
import { paymentsConfig } from "@/features/admin/payments/config";
import { getPayments } from "@/features/admin/payments/queries";
import { reportsConfig } from "@/features/admin/reports/config";
import { getReports } from "@/features/admin/reports/queries";
import { listingsConfig } from "@/features/admin/listings/config";
import { getListings } from "@/features/admin/listings/queries";
import { reviewConfig } from "@/features/admin/review-queue/config";
import { getReviewQueue } from "@/features/admin/review-queue/queries";
import { usersConfig } from "@/features/admin/users/config";
import { getUsers } from "@/features/admin/users/queries";
import { templatesConfig } from "@/features/admin/templates/config";
import { getTemplates } from "@/features/admin/templates/queries";
import { sourcesConfig } from "@/features/admin/sources/config";
import { getSources } from "@/features/admin/sources/queries";
import { schedulesConfig } from "@/features/admin/schedules/config";
import { getSchedules } from "@/features/admin/schedules/queries";
import { selectionConfig } from "@/features/admin/selection/config";
import { getSelection } from "@/features/admin/selection/queries";

// Lists that can be downloaded: the same config and query the screen uses.
// Each one needs its module's permission; lists that hold every customer's rows need "view all".
const EXPORTS: Record<string, { config: ResourceConfig; perm: Permission; list: ListFn }> = {
  selection: { config: selectionConfig, perm: "selection:view", list: getSelection },
  areas: { config: areasConfig, perm: "settings:view", list: getAreas },
  review: { config: reviewConfig, perm: "listings:export", list: getReviewQueue },
  listings: { config: listingsConfig, perm: "listings:export", list: getListings },
  campaigns: { config: campaignsConfig, perm: "campaigns:view", list: getCampaigns },
  templates: { config: templatesConfig, perm: "campaigns:view", list: getTemplates },
  contacts: { config: contactsConfig, perm: "prospects:export", list: getContacts },
  leads: { config: leadsConfig, perm: "leads:export", list: getLeads },
  reports: { config: reportsConfig, perm: "reports:viewAll", list: getReports },
  orders: { config: ordersConfig, perm: "packages:export", list: getOrders },
  payments: { config: paymentsConfig, perm: "packages:export", list: getPayments },
  sources: { config: sourcesConfig, perm: "crawl:view", list: getSources },
  schedules: { config: schedulesConfig, perm: "crawl:view", list: getSchedules },
  packages: { config: packagesConfig, perm: "settings:view", list: getPackages },
  keys: { config: apiKeysConfig, perm: "settings:view", list: getApiKeys },
  users: { config: usersConfig, perm: "users:export", list: (p, take) => getUsers(p, undefined, take) },
  buyers: { config: buyersConfig, perm: "buyers:export", list: (p, take) => listBuyers(p, undefined, take) },
  visits: { config: visitsConfig, perm: "buyers:export", list: listBuyerVisits },
  support: { config: supportConfig, perm: "buyers:export", list: (p, take) => listSupport(p, undefined, take) },
  activity: { config: activityConfig, perm: "audit:export", list: getActivity },
};

// GET /api/admin/export/<resource>?<same params as the screen> -> CSV, streamed page by page
export const GET = route<"session", undefined, undefined, { resource: string }>({
  auth: "session",
  handler: async ({ request, params, auth }) => {
    const entry = Object.hasOwn(EXPORTS, params.resource) ? EXPORTS[params.resource] : undefined;
    if (!entry) throw notFound();
    const actor = await actorOf(auth);
    if (actor.kind !== "STAFF") throw notFound();
    assertCan(actor, entry.perm);
    const { config, list } = entry;
    const base = parseListParams(Object.fromEntries(request.nextUrl.searchParams));
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(ctl) {
        try {
          ctl.enqueue(enc.encode(csvLine(["Sr.", ...config.columns.map((c) => c.label)])));
          let sr = 0;
          for (let page = 1; ; page++) {
            const { rows, total } = await list({ ...base, page }, EXPORT_BATCH);
            for (const r of rows) ctl.enqueue(enc.encode(csvLine([String(++sr), ...config.columns.map((c) => cellText(c, r.cells[c.key] ?? null))])));
            if (rows.length < EXPORT_BATCH || sr >= total) break;
          }
          ctl.close();
        } catch (e) {
          console.error("[admin] export failed:", e);
          ctl.error(e);
        }
      },
    });
    const day = new Date().toISOString().slice(0, 10);
    return new Response(stream, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${params.resource}-${day}.csv"` },
    });
  },
});
