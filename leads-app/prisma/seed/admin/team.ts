import bcrypt from "bcryptjs";
import { ALL_GRANTS, defaultGrants, permissionRows, type Grants } from "@/lib/access/modules";
import { seal } from "@/server/crypto/aead";
import type { SeedContext } from "./context";
import team from "./team.json";

/**
 * Starting permissions for the demo staff (DR-47). "full" holds everything (but is not the hidden
 * super admin), "reviewer" checks listings and reports, "operator" runs outreach and crawls.
 */
const PRESETS: Record<string, Grants> = {
  full: ALL_GRANTS,
  reviewer: {
    overview: ["view"],
    listings: ["view", "viewAll", "update", "approve", "export"],
    reports: ["view", "viewAll", "approve"],
    leads: ["view", "viewAll"],
    buyers: ["view"],
    notifications: ["view"],
    profile: ["view", "update"],
  },
  operator: defaultGrants("STAFF"),
};

/** Staff accounts with a known password and authenticator secret (dev only). Upsert by email. */
export async function seedTeam({ prisma }: SeedContext) {
  const key = process.env.TOTP_ENC_KEY;
  if (!key) throw new Error("TOTP_ENC_KEY must be set to seed staff accounts.");
  const passwordHash = await bcrypt.hash(team.password, 12);
  for (const p of team.people) {
    const rows = permissionRows(PRESETS[p.access] ?? {});
    const data = { fullName: p.name, kind: "STAFF" as const, status: p.active ? ("ACTIVE" as const) : ("SUSPENDED" as const), deactivatedAt: p.active ? null : new Date(), passwordHash, emailVerifiedAt: new Date(), totpSecretEnc: seal(p.totpSecret, key), totpEnabledAt: new Date() };
    await prisma.user.upsert({
      where: { email: p.email },
      create: { email: p.email, ...data, permissions: { create: rows } },
      update: { ...data, permVersion: { increment: 1 }, permissions: { deleteMany: {}, create: rows } },
    });
  }
  return team.people.length;
}
