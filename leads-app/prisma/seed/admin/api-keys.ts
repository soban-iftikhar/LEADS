import { seal } from "@/server/crypto/aead";
import { daysAgo, type SeedContext } from "./context";
import fixtures from "./api-keys.json";

/** API key rows, upserted by service. Keys are sealed the same way the admin does it. */
export async function seedApiKeys(ctx: SeedContext) {
  const enc = process.env.SECRETS_ENC_KEY;
  if (!enc) throw new Error("SECRETS_ENC_KEY must be set (see .env.example).");
  for (const k of fixtures.keys) {
    const data = {
      label: k.label,
      purpose: k.purpose,
      keyEnc: k.key ? seal(k.key, enc) : null,
      last4: k.key ? k.key.slice(-4) : null,
      status: k.status,
      changedAt: k.changedDaysAgo === null ? null : daysAgo(ctx, k.changedDaysAgo),
      archivedAt: null,
    };
    await ctx.prisma.apiCredential.upsert({ where: { service: k.service }, create: { service: k.service, ...data }, update: data });
  }
  return fixtures.keys.length;
}
