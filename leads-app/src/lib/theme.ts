/** Key used by the lamp switch and the pre-paint script. */
export const THEME_STORAGE_KEY = "leads-theme";

export type Theme = "light" | "dark";

/** Collapsed rail is remembered here ("col") and applied before paint like the theme. */
export const RAIL_STORAGE_KEY = "leads-rail";

/** The admin rail remembers its own state. */
export const ADMIN_RAIL_STORAGE_KEY = "leads-admin-rail";

/** Hosts under these are separate sites to a browser: a cookie can't be shared across them. */
const SHARED_HOSTING = ["vercel.app", "netlify.app", "localhost"];

/**
 * The parent domain all three sites sit under (leads.pk for leads.pk, sell.leads.pk and
 * app.leads.pk), so one lamp press carries to the other sites. Null when they share none a
 * browser allows a cookie on; then each site remembers the choice on its own.
 */
export function themeCookieDomain(hosts: string[]): string | null {
  const parts = hosts.map((h) => h.toLowerCase().split(":")[0]!.split(".").reverse());
  const common: string[] = [];
  for (let i = 0; parts.every((p) => p[i] !== undefined && p[i] === parts[0]![i]); i++) common.push(parts[0]![i]!);
  const domain = common.reverse().join(".");
  if (common.length < 2 || SHARED_HOSTING.some((x) => domain === x || domain.endsWith(`.${x}`))) return null;
  return domain;
}

const SITE_HOSTS = [process.env.NEXT_PUBLIC_BUYER_URL, process.env.NEXT_PUBLIC_SELL_URL, process.env.NEXT_PUBLIC_PANEL_URL].flatMap((u) => {
  try {
    return u ? [new URL(u).hostname] : [];
  } catch {
    return [];
  }
});
const COOKIE_DOMAIN = SITE_HOSTS.length === 3 ? themeCookieDomain(SITE_HOSTS) : null;
const COOKIE_TAIL = `;path=/;max-age=31536000;samesite=lax${COOKIE_DOMAIN ? `;domain=.${COOKIE_DOMAIN}` : ""}`;

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme.
 * The shared cookie wins (the last press on any site), then this site's saved choice, then the
 * OS preference, then light.
 */
export const themeScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_STORAGE_KEY}=(dark|light)/);var t=m?m[1]:localStorage.getItem('${THEME_STORAGE_KEY}');if(t!=='dark'&&t!=='light'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-theme',t);var rk=location.pathname.indexOf('/admin')===0?'${ADMIN_RAIL_STORAGE_KEY}':'${RAIL_STORAGE_KEY}';if(localStorage.getItem(rk)==='col')document.documentElement.setAttribute('data-rail','col')}catch(e){document.documentElement.setAttribute('data-theme','light')}})();`;

export function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function writeTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage blocked (private mode): the theme still applies for this page
  }
  try {
    document.cookie = `${THEME_STORAGE_KEY}=${theme}${COOKIE_TAIL}`;
  } catch {
    // cookies blocked: this site still remembers it
  }
  window.dispatchEvent(new CustomEvent("leads-theme", { detail: theme }));
}

