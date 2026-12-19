import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { DEFAULT_THEME, type BrandTheme } from "@/lib/brand-theme";
import { setting } from "@/server/modules/settings/service";

export const THEME_TAG = "site:theme";

const stored = unstable_cache(() => setting("site.theme"), ["site-theme"], { tags: [THEME_TAG], revalidate: 3600 });

/** The colours of every page, email and printed list (Website > Theme). The original ones while the database is down. */
export const siteTheme = cache(async (): Promise<BrandTheme> => {
  try {
    return await stored();
  } catch {
    return DEFAULT_THEME;
  }
});
