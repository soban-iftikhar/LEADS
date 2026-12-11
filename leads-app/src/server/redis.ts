import "server-only";
import { Redis } from "ioredis";
import { env } from "@/server/env";

let client: Redis | undefined;

/** The shared Redis client, created on first use so importing never opens a connection (build, tests). */
export function redis(): Redis {
  client ??= new Redis(env().REDIS_URL, { maxRetriesPerRequest: 2 });
  return client;
}
