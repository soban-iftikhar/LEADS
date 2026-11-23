import { notFound } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { cellText, csvLine } from "@/lib/admin/csv";
import { EXPORT_BATCH } from "@/lib/admin/constants";
import { parseListParams, type ListFn, type ResourceConfig } from "@/lib/admin/resource";
import { accountsConfig } from "@/features/admin/accounts/config";
import { getAccounts } from "@/features/admin/accounts/queries";
import { activityConfig } from "@/features/admin/activity/config";
import { getActivity } from "@/features/admin/activity/queries";
import { apiKeysConfig } from "@/features/admin/api-keys/config";
import { getApiKeys } from "@/features/admin/api-keys/queries";
import { areasConfig } from "@/features/admin/areas/config";
import { getAreas } from "@/features/admin/areas/queries";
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
import { teamConfig } from "@/features/admin/team/config";
import { getTeam } from "@/features/admin/team/queries";
import { templatesConfig } from "@/features/admin/templates/config";
import { getTemplates } from "@/features/admin/templates/queries";
import { sourcesConfig } from "@/features/admin/sources/config";
import { getSources } from "@/features/admin/sources/queries";
import { schedulesConfig } from "@/features/admin/schedules/config";
import { getSchedules } from "@/features/admin/schedules/queries";
import { selectionConfig } from "@/features/admin/selection/config";
import { getSelection } from "@/features/admin/selection/queries";

// Lists that can be downloaded: the same config and query the screen uses.
const EXPORTS: Record<string, { config: ResourceConfig; list: ListFn }> = {
  selection: { config: selectionConfig, list: getSelection },
  areas: { config: areasConfig, list: getAreas },
  review: { config: reviewConfig, list: getReviewQueue },
  listings: { config: listingsConfig, list: getListings },
  campaigns: { config: campaignsConfig, list: getCampaigns },
  templates: { config: templatesConfig, list: getTemplates },
  contacts: { config: contactsConfig, list: getContacts },
  leads: { config: leadsConfig, list: getLeads },
  reports: { config: reportsConfig, list: getReports },
  accounts: { config: accountsConfig, list: getAccounts },
  orders: { config: ordersConfig, list: getOrders },
  payments: { config: paymentsConfig, list: getPayments },
  sources: { config: sourcesConfig, list: getSources },
  schedules: { config: schedulesConfig, list: getSchedules },
  packages: { config: packagesConfig, list: getPackages },
  keys: { config: apiKeysConfig, list: getApiKeys },
  team: { config: teamConfig, list: (p, take) => getTeam(p, "", take) },
  activity: { config: activityConfig, list: getActivity },
};

// GET /api/admin/export/<resource>?<same params as the screen> -> CSV, streamed page by page
export const GET = route<"admin:access", undefined, undefined, { resource: string }>({
  auth: "admin:access",
  handler: async ({ request, params }) => {
    const entry = Object.hasOwn(EXPORTS, params.resource) ? EXPORTS[params.resource] : undefined;
    if (!entry) throw notFound();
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
