/**
 * The three sites served by this one app (DR-46). Their public origins come from env; the
 * NEXT_PUBLIC_ values are inlined at build time, so these helpers work in client code too.
 *
 *   buyer  leads.pk        public catalog for buyers
 *   sell   sell.leads.pk   seller promo, pricing, sign-up buttons
 *   panel  app.leads.pk    one panel for staff, owners, agents and agencies
 */
export const SITES = ["buyer", "sell", "panel"] as const;
export type Site = (typeof SITES)[number];

const DEV_PORT = "3000";

/** Origin of a site, without a trailing slash. */
export function siteOrigin(site: Site): string {
  const raw =
    site === "buyer" ? process.env.NEXT_PUBLIC_BUYER_URL : site === "sell" ? process.env.NEXT_PUBLIC_SELL_URL : process.env.NEXT_PUBLIC_PANEL_URL;
  const fallback = `http://${site === "buyer" ? "leads" : site === "sell" ? "sell" : "app"}.localhost:${DEV_PORT}`;
  return new URL(raw || fallback).origin;
}

/** Absolute URL on a site: siteUrl("panel", "/leads/123"). `path` must start with "/". */
export function siteUrl(site: Site, path = "/"): string {
  return `${siteOrigin(site)}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Which site a Host header belongs to, or null for a host we don't serve. */
export function siteForHost(host: string | null | undefined): Site | null {
  if (!host) return null;
  const h = host.toLowerCase();
  return SITES.find((s) => new URL(siteOrigin(s)).host === h) ?? null;
}
