import "server-only";
import { siteUrl, type Site } from "@/lib/sites";
import { env } from "@/server/env";

const LOCAL = /(?:^|\.)localhost$|^127\.0\.0\.1$/;

/**
 * A link for a message to a real person, or null when it would only open on this computer: the app
 * running on a laptop against the live database must never send someone a localhost address.
 */
export function linkForPeople(site: Site, path: string): string | null {
  const url = siteUrl(site, path);
  return LOCAL.test(new URL(url).hostname) && !LOCAL.test(new URL(env().DATABASE_URL).hostname) ? null : url;
}
