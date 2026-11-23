import "server-only";
import crypto from "node:crypto";
import { prisma } from "@/server/db";

/** Real-visitor telemetry: web vitals samples and browser errors grouped by fingerprint. */

export type VitalSample = { name: "LCP" | "INP" | "CLS" | "FCP" | "TTFB"; value: number; path: string; device: "mobile" | "desktop" };
export type ErrorReport = { message: string; stack?: string; path: string };

// numbers and ids in a path make every page its own row: /leads/<uuid> -> /leads/:id
const cleanPath = (p: string) => p.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n").slice(0, 200);

export async function recordVitals(items: VitalSample[]): Promise<void> {
  await prisma.webVital.createMany({ data: items.map((v) => ({ ...v, path: cleanPath(v.path) })) });
}

/** Same message and first stack frame = same error; seeing it again after "fixed" reopens it. */
export function fingerprint(message: string, stack?: string): string {
  const frame = (stack ?? "").split("\n").find((l) => /at |@/.test(l))?.replace(/:\d+:\d+\)?$/, "").trim() ?? "";
  return crypto.createHash("sha256").update(`${message.slice(0, 300)}|${frame}`).digest("hex").slice(0, 40);
}

export async function recordErrors(items: ErrorReport[]): Promise<void> {
  const now = new Date();
  for (const e of items) {
    const fp = fingerprint(e.message, e.stack);
    const data = { message: e.message.slice(0, 500), where: cleanPath(e.path), stack: e.stack?.slice(0, 4000) ?? null, lastSeenAt: now };
    await prisma.clientError.upsert({ where: { fingerprint: fp }, create: { fingerprint: fp, ...data }, update: { ...data, count: { increment: 1 }, status: "OPEN" } });
  }
}
