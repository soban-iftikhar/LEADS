/** Which admin section an audited table belongs to ("where" on the activity log). */
export const SECTION_OF: Record<string, string> = {
  masterListing: "Properties",
  locality: "Properties",
  duplicate_pair: "Properties",
  listing: "Listings",
  campaign: "Outreach",
  message: "Outreach",
  messageTemplate: "Outreach",
  contact: "Outreach",
  lead: "Leads",
  leadReport: "Leads",
  user: "Users",
  visitRequest: "Buyers",
  supportRequest: "Buyers",
  order: "Customers",
  payment: "Customers",
  portal: "Crawlers",
  crawlSchedule: "Crawlers",
  blogPost: "Blog",
  appSetting: "Settings",
  packagePlan: "Settings",
  apiCredential: "Settings",
  clientError: "Settings",
};

export const SECTIONS = [...new Set(Object.values(SECTION_OF))];

/** Tables in a section, for the filter. */
export const entitiesOf = (section: string) => Object.entries(SECTION_OF).flatMap(([entity, s]) => (s.toLowerCase() === section ? [entity] : []));

/** "listing.reviewed" -> "Listing reviewed", for rows written before summaries existed. */
export const describeAction = (action: string) => {
  const s = action.replace(/[._]/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
