import "server-only";
import { open } from "@/server/crypto/aead";
import { prisma } from "@/server/db";
import { notArchived } from "@/server/db/soft-delete";
import { env } from "@/server/env";

const KEEP_MS = 60_000;
const cache = new Map<string, { key: string | null; until: number }>();

/**
 * The key saved for a service in Settings > API keys (DR-62), or null: not saved, deleted, or sealed
 * with another SECRETS_ENC_KEY. Callers then use the environment's. Kept for a minute, so a replaced
 * key is in use within one. The worker reads the same row (python-service leads/apikeys.py).
 */
export async function storedKey(service: string): Promise<string | null> {
  const secret = env().SECRETS_ENC_KEY;
  if (!secret) return null;
  const hit = cache.get(service);
  if (hit && hit.until > Date.now()) return hit.key;
  let key: string | null = null;
  try {
    const row = await prisma.apiCredential.findFirst({ where: { service, keyEnc: { not: null }, ...notArchived() }, select: { keyEnc: true } });
    key = row?.keyEnc ? open(row.keyEnc, secret) : null;
  } catch (e) {
    console.error(`[keys] the saved ${service} key can't be read:`, String(e).slice(0, 200));
  }
  cache.set(service, { key, until: Date.now() + KEEP_MS });
  return key;
}

/** After a key is saved, so this server uses it at once. */
export const forgetStoredKey = (service: string): void => void cache.delete(service);
