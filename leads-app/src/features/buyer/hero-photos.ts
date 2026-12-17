/**
 * Background photos for the buyer home hero, per city (the city switch picks the set), in the order they
 * play. Files are in public/hero at two widths (1280 and 2000, WebP, kept wide enough for `focus` to frame
 * them). All are free to use commercially without attribution: Unsplash License or Pexels License;
 * `source` records where each came from.
 *
 * A city without a set of its own shows the first set. To add one: put `<name>-1280.webp` and
 * `<name>-2000.webp` in public/hero and list them under the city's slug (config.regions.slug).
 */
export type HeroPhoto = {
  /** File name in public/hero, without the width and extension. */
  file: string;
  /** CSS object-position: the point that must stay in view however the hero crops the photo. */
  focus: string;
  source: string;
};

const HERO_SETS: Record<string, HeroPhoto[]> = {
  islamabad: [
    { file: "faisal-mosque-margalla", focus: "62% 55%", source: "https://unsplash.com/photos/faisal-mosque-in-islamabad-1x3qakkpzZU" },
    { file: "islamabad-dusk", focus: "50% 40%", source: "https://www.pexels.com/photo/aerial-view-of-islamabad-cityscape-at-dusk-38773558/" },
    { file: "pakistan-monument", focus: "50% 60%", source: "https://unsplash.com/photos/white-and-brown-dome-building-under-blue-sky-during-daytime-Xrcuos3BUMU" },
    { file: "islamabad-expressway", focus: "45% 60%", source: "https://www.pexels.com/photo/aerial-view-of-islamabad-expressway-in-pakistan-37937785/" },
    { file: "margalla-road", focus: "50% 55%", source: "https://unsplash.com/photos/a-wet-road-with-a-yellow-guard-rail-on-the-side-xmABvA9TpZE" },
    { file: "faisal-mosque-sunset", focus: "60% 52%", source: "https://unsplash.com/photos/modern-mosque-with-mountains-in-the-background-at-sunset-X9e5A0zcqvY" },
    { file: "margalla-hills", focus: "50% 50%", source: "https://unsplash.com/photos/a-view-of-a-mountain-range-from-a-wooded-area-3vSzRl8uAfI" },
    { file: "islamabad-from-monal", focus: "50% 55%", source: "https://unsplash.com/photos/faisal-mosque-in-islamabad-pakistan-at-dusk-C89bwuEquiU" },
  ],
  rawalpindi: [
    { file: "rawalpindi-sunset", focus: "50% 50%", source: "https://www.pexels.com/photo/cars-on-road-near-buildings-during-sunset-8583526/" },
    { file: "rawalpindi-street", focus: "40% 55%", source: "https://www.pexels.com/photo/colorful-pakistani-truck-in-rawalpindi-street-32753946/" },
  ],
};

const FIRST = Object.values(HERO_SETS)[0]!;

/** The hero photos for a city, by its slug. */
export const heroPhotosFor = (citySlug: string): HeroPhoto[] => HERO_SETS[citySlug] ?? FIRST;

export const heroSrcSet = (file: string) => `/hero/${file}-1280.webp 1280w, /hero/${file}-2000.webp 2000w`;
