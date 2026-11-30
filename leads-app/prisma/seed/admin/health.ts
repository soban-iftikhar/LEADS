import crypto from "node:crypto";
import { DAY_MS, type SeedContext } from "./context";
import health from "./health.json";

const unit = (key: string) => crypto.createHash("sha1").update(key).digest().readUInt32BE(0) / 2 ** 32;

/** Web-vitals samples for the last week and a few grouped errors (rebuilt each run). */
export async function seedHealth({ prisma, now }: SeedContext) {
  const rows = health.vitals.flatMap((v) =>
    Array.from({ length: v.samples }, (_, i) => ({
      name: v.name,
      device: v.device,
      value: Math.max(0, v.typical + (unit(`${v.name}${v.device}${i}`) - 0.5) * 2 * v.spread),
      path: health.paths[i % health.paths.length],
      createdAt: new Date(now.getTime() - unit(`t${v.name}${v.device}${i}`) * 7 * DAY_MS),
    })),
  );
  await prisma.webVital.deleteMany({});
  await prisma.webVital.createMany({ data: rows });
  for (const e of health.errors) {
    const fingerprint = `seed-${crypto.createHash("sha1").update(e.message).digest("hex").slice(0, 20)}`;
    const data = { message: e.message, where: e.where, stack: e.stack, count: e.count, status: e.status, lastSeenAt: new Date(now.getTime() - 3 * 3_600_000) };
    await prisma.clientError.upsert({ where: { fingerprint }, create: { fingerprint, ...data }, update: data });
  }
  return `${rows.length} vitals, ${health.errors.length} errors`;
}
