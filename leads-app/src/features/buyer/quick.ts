import { searchHref, type Filters } from "./query";

// The footer's quick searches for one city, in the way buyers search portals here: by size in
// marla and kanal, by bedrooms, by budget and by area. Every link is a real search, so it works
// for any city and any area in the config tables, with or without listings today.

export type QuickLink = { label: string; href: string };
export type QuickColumn = { title: string; links: QuickLink[] };
export type QuickArea = { name: string; slug: string };

const LAC = 100_000;
const CRORE = 10_000_000;
/** Links per column, so the four columns come out the same length. */
export const QUICK_ROWS = 10;

const sized = (n: number, unit: "marla" | "kanal"): Partial<Filters> => ({ size_min: n, size_max: n, unit });

export function quickColumns(city: { slug: string; name: string }, areas: QuickArea[]): QuickColumn[] {
  const at = (label: string, f: Partial<Filters>): QuickLink => ({ label, href: searchHref(city.slug, f) });
  // property types (DR-57), the same nesting as the header menus: group, then type
  const house = { type: "residential", sub: "house" } as const;
  const flat = { type: "residential", sub: "flat" } as const;
  const shop = { type: "commercial" } as const;
  const plot = { type: "land" } as const;
  const top = (n: number, from = 0) => areas.slice(from, from + n);

  const residential = [
    at(`Houses for sale in ${city.name}`, house),
    at(`Flats for sale in ${city.name}`, flat),
    at("5 Marla houses", { ...house, ...sized(5, "marla") }),
    at("7 Marla houses", { ...house, ...sized(7, "marla") }),
    at("10 Marla houses", { ...house, ...sized(10, "marla") }),
    at("1 Kanal houses", { ...house, ...sized(1, "kanal") }),
    at("1 bedroom flats", { ...flat, beds: 1 }),
    at("2 bedroom flats", { ...flat, beds: 2 }),
    at("3 bedroom flats", { ...flat, beds: 3 }),
    at("Houses under 2 crore", { ...house, max: 2 * CRORE }),
  ];
  const commercial = [
    at(`Commercial property in ${city.name}`, shop),
    at(`Shops for sale in ${city.name}`, { ...shop, sub: "shop" }),
    at(`Offices for sale in ${city.name}`, { ...shop, sub: "office" }),
    at("Under 1 crore", { ...shop, max: CRORE }),
    at("1 to 5 crore", { ...shop, min: CRORE, max: 5 * CRORE }),
    at("Above 5 crore", { ...shop, min: 5 * CRORE }),
    at("Up to 500 sq ft", { ...shop, size_max: 500, unit: "sqft" }),
    at("500 to 1,000 sq ft", { ...shop, size_min: 500, size_max: 1000, unit: "sqft" }),
    at("Above 1,000 sq ft", { ...shop, size_min: 1000, unit: "sqft" }),
    ...top(1).map((a) => at(`Commercial in ${a.name}`, { ...shop, area: [a.slug] })),
  ];
  const plots = [
    at(`Plots for sale in ${city.name}`, plot),
    at("Residential plots", { ...plot, sub: "residential-plot" }),
    at("Commercial plots", { ...plot, sub: "commercial-plot" }),
    at("5 Marla plots", { ...plot, ...sized(5, "marla") }),
    at("7 Marla plots", { ...plot, ...sized(7, "marla") }),
    at("10 Marla plots", { ...plot, ...sized(10, "marla") }),
    at("1 Kanal plots", { ...plot, ...sized(1, "kanal") }),
    at("2 Kanal plots", { ...plot, ...sized(2, "kanal") }),
    at("Plots under 50 lac", { ...plot, max: 50 * LAC }),
    at("Plots under 1 crore", { ...plot, max: CRORE }),
  ];
  // the areas not already named in the columns above, so no link repeats
  const places = [...top(QUICK_ROWS, 3), ...top(3)].slice(0, QUICK_ROWS).map((a) => at(`Property in ${a.name}`, { area: [a.slug] }));

  return [
    { title: "Houses and flats", links: residential },
    { title: "Commercial", links: commercial },
    { title: "Plots", links: plots },
    { title: "Popular areas", links: places },
  ].map((c) => ({ ...c, links: c.links.slice(0, QUICK_ROWS) }));
}
