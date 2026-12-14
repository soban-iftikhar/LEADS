// Creates or updates the hidden super admin (DR-48) from env. Idempotent: run it after every deploy
// or whenever the password in env changes. The super admin holds every permission, is never listed
// or counted in Users, and can't be edited or disabled from the panel. There is only ever one.
//
//   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... [SUPER_ADMIN_NAME=...] npm run admin:super
//
// Two-step sign-in is off for now (see src/server/auth/two-factor.ts), so no authenticator secret is made.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { ALL_GRANTS, permissionRows } from "@/lib/access/modules";
// import { newTotpSecret } from "@/server/auth/totp";

const input = z
  .object({
    SUPER_ADMIN_EMAIL: z.email().transform((v) => v.trim().toLowerCase()),
    SUPER_ADMIN_PASSWORD: z.string().min(8, "must be at least 8 characters"),
    SUPER_ADMIN_NAME: z.string().trim().min(2).default("LEADS Admin"),
  })
  .safeParse(process.env);
if (!input.success) {
  console.error(`Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD: ${input.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  process.exit(1);
}
const { SUPER_ADMIN_EMAIL: email, SUPER_ADMIN_PASSWORD: password, SUPER_ADMIN_NAME: name } = input.data;

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, kind: true } });
  if (existing && existing.kind !== "STAFF") throw new Error(`${email} belongs to a customer or buyer account. Use another email.`);
  // const totp = existing?.totpSecretEnc ? null : newTotpSecret(email);
  const data = {
    fullName: name,
    kind: "STAFF" as const,
    isSuperAdmin: true,
    status: "ACTIVE" as const,
    passwordHash: await bcrypt.hash(password, 12),
    passwordChangedAt: new Date(), // old sessions end when the password in env changes
    emailVerifiedAt: new Date(),
    deactivatedAt: null,
    failedLoginCount: 0,
    lockedUntil: null,
    // ...(totp ? { totpSecretEnc: totp.secretEnc, totpEnabledAt: new Date() } : {}),
  };
  await prisma.$transaction(async (tx) => {
    // only one super admin: anyone else who had the flag becomes visible staff with full permissions,
    // so nobody is locked out by this script
    const others = await tx.user.findMany({ where: { isSuperAdmin: true, email: { not: email } }, select: { id: true } });
    for (const o of others) {
      await tx.user.update({ where: { id: o.id }, data: { isSuperAdmin: false, permVersion: { increment: 1 }, permissions: { deleteMany: {}, create: permissionRows(ALL_GRANTS) } } });
    }
    await tx.user.upsert({ where: { email }, create: { email, ...data }, update: { ...data, permVersion: { increment: 1 } } });
  });
  console.log(`Super admin ready: ${email}`);
  // if (totp) console.log(`Authenticator setup (shown once; scan as a QR code or enter the secret): ${totp.uri}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
