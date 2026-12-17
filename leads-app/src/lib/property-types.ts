/**
 * Property types (DR-57): the finer type of a listing, stored in `listings.sub_type`, picked in the
 * listing form under the four form types and offered as nested filters on the buyer site.
 * Names follow Zameen's menus; commercial adds the kinds Pakistani portals list beyond them.
 */
export type FormType = "HOUSE" | "FLAT" | "PLOT" | "COMMERCIAL";
export type TypeGroup = "residential" | "commercial" | "land";

export type PropertyType = {
  slug: string;
  label: string;
  plural: string;
  /** The form's type this belongs to (listings.category). */
  form: FormType;
  group: TypeGroup;
  /**
   * The form type's fallback: a listing of that form type without a valid type counts, and is found, as
   * this one, so every group's types always add up to its total.
   */
  base?: true;
};

const t = (group: TypeGroup, form: FormType, slug: string, label: string, plural: string, base?: true): PropertyType => ({ slug, label, plural, form, group, ...(base ? { base } : {}) });

export const PROPERTY_TYPES: readonly PropertyType[] = [
  t("residential", "HOUSE", "house", "House", "Houses", true),
  t("residential", "FLAT", "flat", "Flat", "Flats", true),
  t("residential", "HOUSE", "upper-portion", "Upper portion", "Upper portions"),
  t("residential", "HOUSE", "lower-portion", "Lower portion", "Lower portions"),
  t("residential", "HOUSE", "farm-house", "Farm house", "Farm houses"),
  t("residential", "FLAT", "penthouse", "Penthouse", "Penthouses"),
  t("residential", "HOUSE", "room", "Room", "Rooms"),

  t("land", "PLOT", "residential-plot", "Residential plot", "Residential plots", true),
  t("land", "PLOT", "commercial-plot", "Commercial plot", "Commercial plots"),
  t("land", "PLOT", "agricultural-land", "Agricultural land", "Agricultural land"),
  t("land", "PLOT", "industrial-land", "Industrial land", "Industrial land"),
  t("land", "PLOT", "plot-file", "Plot file", "Plot files"),
  t("land", "PLOT", "plot-form", "Plot form", "Plot forms"),

  t("commercial", "COMMERCIAL", "shop", "Shop", "Shops"),
  t("commercial", "COMMERCIAL", "office", "Office", "Offices"),
  t("commercial", "COMMERCIAL", "plaza", "Plaza", "Plazas"),
  t("commercial", "COMMERCIAL", "building", "Building", "Buildings"),
  t("commercial", "COMMERCIAL", "showroom", "Showroom", "Showrooms"),
  t("commercial", "COMMERCIAL", "warehouse", "Warehouse", "Warehouses"),
  t("commercial", "COMMERCIAL", "factory", "Factory", "Factories"),
  t("commercial", "COMMERCIAL", "hall", "Hall", "Halls"),
  t("commercial", "COMMERCIAL", "hotel", "Hotel", "Hotels"),
  t("commercial", "COMMERCIAL", "restaurant", "Restaurant", "Restaurants"),
  t("commercial", "COMMERCIAL", "school", "School", "Schools"),
  t("commercial", "COMMERCIAL", "hospital", "Hospital", "Hospitals"),
  t("commercial", "COMMERCIAL", "gym", "Gym", "Gyms"),
  t("commercial", "COMMERCIAL", "other-commercial", "Other commercial", "Other commercial", true),
];

export const TYPE_SLUGS = PROPERTY_TYPES.map((p) => p.slug) as [string, ...string[]];

const BY_SLUG = new Map(PROPERTY_TYPES.map((p) => [p.slug, p]));

export const propertyType = (slug: string | null | undefined): PropertyType | null => (slug && BY_SLUG.get(slug)) || null;

/** The types a form type offers, in menu order. */
export const typesForForm = (form: string): PropertyType[] => PROPERTY_TYPES.filter((p) => p.form === form);

/** The types under a buyer-site group, in menu order. */
export const typesInGroup = (group: string): PropertyType[] => PROPERTY_TYPES.filter((p) => p.group === group);

/** The type a listing counts as: its own when set and valid for its form type, else the form type's base, else none. */
export function typeOfListing(l: { category: string; subType?: string | null }): PropertyType | null {
  const own = propertyType(l.subType);
  if (own && own.form === l.category) return own;
  return PROPERTY_TYPES.find((p) => p.form === l.category && p.base) ?? null;
}

/**
 * The listings a type finds, in the same terms as `typeOfListing` counts them: its own slug, or for the
 * fallback type also no type or one that is not a type of that form type. A Prisma `where` fragment.
 */
export function typeFilter(t: PropertyType): { category: FormType; subType?: string; OR?: ({ subType: null } | { subType: { notIn: string[] } })[] } {
  if (!t.base) return { category: t.form, subType: t.slug };
  const others = typesForForm(t.form).filter((x) => !x.base).map((x) => x.slug);
  return { category: t.form, OR: [{ subType: null }, { subType: { notIn: others } }] };
}

/** True when `slug` is a type of that form type (empty means none chosen). */
export const fitsForm = (slug: string, form: string) => !slug || propertyType(slug)?.form === form;
