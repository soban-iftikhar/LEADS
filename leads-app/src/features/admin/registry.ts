import "server-only";
import { activityConfig } from "@/features/admin/activity/config";
import { apiKeysConfig } from "@/features/admin/api-keys/config";
import { areasConfig } from "@/features/admin/areas/config";
import { blogConfig } from "@/features/admin/blog/config";
import { buyersConfig, supportConfig, visitsConfig } from "@/features/admin/buyers/config";
import { campaignsConfig } from "@/features/admin/campaigns/config";
import { contactsConfig } from "@/features/admin/contacts/config";
import { leadsConfig } from "@/features/admin/leads/config";
import { listingsConfig } from "@/features/admin/listings/config";
import { ordersConfig } from "@/features/admin/orders/config";
import { packagesConfig } from "@/features/admin/packages/config";
import { paymentsConfig } from "@/features/admin/payments/config";
import { reportsConfig } from "@/features/admin/reports/config";
import { reviewConfig } from "@/features/admin/review-queue/config";
import { schedulesConfig } from "@/features/admin/schedules/config";
import { selectionConfig } from "@/features/admin/selection/config";
import { sourcesConfig } from "@/features/admin/sources/config";
import { templatesConfig } from "@/features/admin/templates/config";
import { usersConfig } from "@/features/admin/users/config";
import type { Permission } from "@/lib/access/modules";
import { abilitiesFor, parseListParams, type ListFn, type ListParams, type RecordDetails, type ResourceConfig, type Stat, type StatSet } from "@/lib/admin/resource";
import type { Option } from "@/lib/options";
import { requireStaffPage } from "@/server/access";
import type { ArchivableModel } from "@/server/db/soft-delete";
import { notFound } from "@/server/http/errors";
import { countActivity, activityDetails, activityPeople, activityStats, listActivity } from "@/server/modules/admin/activity";
import { countApiKeys, apiKeyStats, listApiKeys } from "@/server/modules/admin/api-keys";
import { countAreas, areaStats, listAreas, regionOptions, setAreasActive } from "@/server/modules/admin/areas";
import { blogStats, countBlog, articleDetails, listArticles, setArticlesPublished } from "@/server/modules/admin/blog";
import { countBuyers, countSupport, countVisits, buyerDetails, buyerStats, deleteBuyers, deleteSupport, deleteVisits, listBuyers, listBuyerVisits, listSupport, setBuyersActive, setSupportOpen, supportDetails, supportStats, supportTopics, visitStats } from "@/server/modules/admin/buyers";
import { countCampaigns, campaignStats, listCampaigns, setCampaignsRunning } from "@/server/modules/admin/campaigns";
import { countContacts, contactStats, listContacts, setContactsAllowed } from "@/server/modules/admin/contacts";
import type { AdminActor } from "@/server/modules/admin/guard";
import { countLeads, leadDetails, leadStats, listLeads } from "@/server/modules/admin/leads";
import { countListings, countReviewQueue, listAllListings, listingDetails, listingStats, listReviewQueue, reviewStats, setListingsActive } from "@/server/modules/admin/listings";
import { areaFilter, areaOptions, cityFilter, customerOptions, liveListingOptions, planFilter, planOnSaleOptions, portalFilter } from "@/server/modules/admin/options";
import { listOrders, orderDetails, orderStats } from "@/server/modules/admin/orders";
import { countPackages, listPackages, packageStats, setPackagesOnSale } from "@/server/modules/admin/packages";
import { countPayments, listPayments, methodOptions, paymentStats } from "@/server/modules/admin/payments";
import { countReports, listReports, reportDetails, reportStats } from "@/server/modules/admin/reports";
import { countSchedules, listSchedules, scheduleStats, setSchedulesOn, sourceChoices } from "@/server/modules/admin/schedules";
import { countSelection, listSelection, scrapedTypes, selectionDetails, selectionStats } from "@/server/modules/admin/selection";
import { listSources, setSourcesOn, sourceStats } from "@/server/modules/admin/sources";
import { countTemplates, listTemplates, setTemplatesActive, templateStats } from "@/server/modules/admin/templates";
import { countUsers, deleteUsers, listUsers, setUsersActive, userDetails, userStats } from "@/server/modules/admin/users";

/**
 * Every admin list in one place: its config, the screen it lives on, and the server side of each
 * thing a list can do. The pages, View, Delete, the status dropdown and the exports all read from
 * here, so a list can't be opened, changed or downloaded with a different permission than it says.
 */
type Resource = {
  config: ResourceConfig;
  path: string;
  /** Opening the list. Lists that hold every customer's rows need "view all". */
  view: Permission;
  list: ListFn;
  /** How many records match, without loading them. */
  count?: (params: ListParams) => Promise<number>;
  stats?: () => Promise<StatSet>;
  /** Filters whose choices are already among the numbers, so "More stats" skips them. */
  counted?: string[];
  /** Filter and form choices from the database, by key. */
  options?: Record<string, () => Promise<Option[]> | Option[]>;
  details?: (id: string) => Promise<RecordDetails>;
  /** On/off in the status column. Returns how many changed. */
  toggle?: (actor: AdminActor, ids: string[], on: boolean) => Promise<number>;
  /** Soft delete: the table whose archived_at is stamped… */
  model?: ArchivableModel;
  /** …or a real delete. */
  remove?: (actor: AdminActor, ids: string[]) => Promise<number>;
};

const place = { city: cityFilter, area: areaFilter };

const RESOURCES: Record<string, Resource> = {
  users: { config: usersConfig, path: "/admin/users", view: "users:view", list: listUsers, count: countUsers, stats: userStats, counted: ["type", "email", "whatsapp"], options: { city: cityFilter }, details: userDetails, toggle: setUsersActive, remove: deleteUsers },
  selection: { config: selectionConfig, path: "/admin/properties/selection", view: "selection:view", list: listSelection, count: countSelection, stats: selectionStats, counted: ["type", "number"], options: { ...place, type: scrapedTypes, portal: portalFilter }, details: selectionDetails, model: "masterListing" },
  areas: { config: areasConfig, path: "/admin/properties/areas", view: "settings:view", list: listAreas, count: countAreas, stats: areaStats, counted: ["kind", "hasListings"], options: { city: cityFilter, regionId: regionOptions }, toggle: setAreasActive, model: "locality" },
  listings: { config: listingsConfig, path: "/admin/listings", view: "listings:viewAll", list: listAllListings, count: countListings, stats: listingStats, counted: ["blocked"], options: { ...place, customerId: customerOptions, localityId: areaOptions }, details: listingDetails, toggle: setListingsActive, model: "listing" },
  review: { config: reviewConfig, path: "/admin/listings/review", view: "listings:viewAll", list: listReviewQueue, count: countReviewQueue, stats: reviewStats, options: { ...place, customerId: customerOptions, localityId: areaOptions }, details: listingDetails, model: "listing" },
  campaigns: { config: campaignsConfig, path: "/admin/outreach/campaigns", view: "campaigns:view", list: listCampaigns, count: countCampaigns, stats: campaignStats, options: place, toggle: setCampaignsRunning, model: "campaign" },
  templates: { config: templatesConfig, path: "/admin/outreach/templates", view: "campaigns:view", list: listTemplates, count: countTemplates, stats: templateStats, counted: ["purpose", "active"], toggle: setTemplatesActive, model: "messageTemplate" },
  contacts: { config: contactsConfig, path: "/admin/outreach/contacts", view: "prospects:view", list: listContacts, count: countContacts, stats: contactStats, counted: ["type", "dnc"], toggle: setContactsAllowed, model: "contact" },
  leads: { config: leadsConfig, path: "/admin/leads", view: "leads:viewAll", list: listLeads, count: countLeads, stats: leadStats, counted: ["stage", "counts"], options: place, details: leadDetails, model: "lead" },
  reports: { config: reportsConfig, path: "/admin/leads/reports", view: "reports:viewAll", list: listReports, count: countReports, stats: reportStats, counted: ["reason"], options: { city: cityFilter }, details: reportDetails, model: "leadReport" },
  buyers: { config: buyersConfig, path: "/admin/buyers", view: "buyers:view", list: listBuyers, count: countBuyers, stats: buyerStats, counted: ["visits", "contacted", "saved"], details: buyerDetails, toggle: setBuyersActive, remove: deleteBuyers },
  visits: { config: visitsConfig, path: "/admin/buyers/visits", view: "buyers:view", list: listBuyerVisits, count: countVisits, stats: visitStats, counted: ["time"], options: place, remove: deleteVisits },
  support: { config: supportConfig, path: "/admin/buyers/messages", view: "buyers:view", list: listSupport, count: countSupport, stats: supportStats, counted: ["kind", "type"], options: { topic: supportTopics }, details: supportDetails, toggle: setSupportOpen, remove: deleteSupport },
  blog: { config: blogConfig, path: "/admin/website/blog", view: "website:view", list: listArticles, count: countBlog, stats: blogStats, counted: ["category"], details: articleDetails, toggle: setArticlesPublished, model: "blogPost" },
  orders: { config: ordersConfig, path: "/admin/customers/orders", view: "packages:viewAll", list: listOrders, stats: orderStats, options: { city: cityFilter, plan: planFilter, listingId: liveListingOptions, planId: planOnSaleOptions }, details: orderDetails, model: "order" },
  payments: { config: paymentsConfig, path: "/admin/customers/payments", view: "packages:viewAll", list: listPayments, count: countPayments, stats: paymentStats, options: { method: methodOptions, plan: planFilter }, model: "payment" },
  sources: { config: sourcesConfig, path: "/admin/crawlers/sources", view: "crawl:view", list: listSources, stats: sourceStats, toggle: setSourcesOn },
  schedules: { config: schedulesConfig, path: "/admin/crawlers/schedules", view: "crawl:view", list: listSchedules, count: countSchedules, stats: scheduleStats, counted: ["repeat"], options: { source: portalFilter, portals: sourceChoices }, toggle: setSchedulesOn, model: "crawlSchedule" },
  packages: { config: packagesConfig, path: "/admin/settings/packages", view: "settings:view", list: listPackages, count: countPackages, stats: packageStats, counted: ["sold"], toggle: setPackagesOnSale, model: "packagePlan" },
  keys: { config: apiKeysConfig, path: "/admin/settings/keys", view: "settings:view", list: listApiKeys, count: countApiKeys, stats: apiKeyStats, model: "apiCredential" },
  activity: { config: activityConfig, path: "/admin/settings/activity", view: "audit:view", list: listActivity, count: countActivity, stats: activityStats, options: { who: activityPeople }, details: activityDetails },
};

export function adminResource(key: string): Resource {
  const r = Object.hasOwn(RESOURCES, key) ? RESOURCES[key] : undefined;
  if (!r) throw notFound();
  return r;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Everything a list screen needs: the permission check, then one page of rows, stats and choices. */
export async function adminList(key: string, searchParams: SearchParams) {
  const { config, path, view, list, stats, options = {} } = adminResource(key);
  const actor = await requireStaffPage(view, path);
  const params = parseListParams(await searchParams);
  const [result, numbers, ...choices] = await Promise.all([list(params, undefined, actor), stats?.(), ...Object.values(options).map((load) => load())]);
  return {
    config,
    params,
    result,
    can: abilitiesFor(config, actor.grants),
    stats: numbers,
    options: Object.fromEntries(Object.keys(options).map((k, i) => [k, choices[i]!])),
    grants: actor.grants,
  };
}

/** A filter with more choices than this (areas) shows its biggest ones. */
const CHOICES_MAX = 6;
const AT_ONCE = 8;
const FILTER_ICON: Record<string, Stat["icon"]> = { city: "map", area: "pin", customer: "user", seller: "user", who: "user", portal: "globe", source: "globe", beds: "bed", plan: "box", method: "card", topic: "chat", channel: "whatsapp", language: "globe" };

/** Records per choice of every dropdown filter, as cards like the others. Yes/no filters count the yes. */
export async function filterStats(key: string): Promise<Stat[]> {
  const { config, list, count, options = {}, counted = [] } = adminResource(key);
  const total = count ?? (async (p: ListParams) => (await list(p, 1)).total);
  const out: Stat[] = [];
  for (const f of config.filters ?? []) {
    if (f.kind !== "select" || counted.includes(f.key)) continue;
    const all = (await options[f.key]?.()) ?? f.options ?? [];
    const yes = all.length === 2 && all.find((o) => o.value === "yes" && o.label === "Yes");
    const choices = yes ? [{ value: "yes", label: f.label }] : all;
    const cards: (Stat & { value: number })[] = [];
    for (let i = 0; i < choices.length; i += AT_ONCE)
      cards.push(...(await Promise.all(choices.slice(i, i + AT_ONCE).map(async (o) => ({ label: /^\d+$/.test(o.label) ? `${o.label} ${f.label.toLowerCase()}` : o.label, value: await total(parseListParams({ [`f_${f.key}`]: o.value })), icon: FILTER_ICON[f.key] ?? "tag" })))));
    out.push(...(cards.length > CHOICES_MAX ? cards.filter((c) => c.value > 0).sort((a, b) => b.value - a.value).slice(0, CHOICES_MAX) : cards));
  }
  return out;
}
