import "server-only";
import type { Prisma } from "@prisma/client";
import { pageWindow, shortRef, type ListParams, type ListResult, type PillTone, type Row, type StatSet } from "@/lib/admin/resource";
import { formatDay } from "@/lib/format";
import { orderFor } from "@/lib/sort";
import { open, seal } from "@/server/crypto/aead";
import { prisma } from "@/server/db";
import { archiveScope, notArchived } from "@/server/db/soft-delete";
import { env } from "@/server/env";
import { AppError, conflict, notFound } from "@/server/http/errors";
import { forgetStoredKey } from "@/server/integrations/stored-key";
import { audit } from "@/server/modules/audit/service";
import { days, filterWhere, has, refSearch, when, type FilterMap } from "./filters";
import type { AdminActor } from "./guard";
import { tabCounts } from "./lists";

/**
 * API keys (ADMIN_BUILD 6.9). Keys are sealed with SECRETS_ENC_KEY and only their last four
 * characters leave the server. "Test" calls the provider from here, and so does saving a new key.
 * Gemini's key is read from here by the site and the worker (DR-62); the other services still take
 * theirs from the server's environment.
 */

const STATUS: Record<string, { label: string; tone: PillTone }> = {
  CONNECTED: { label: "Connected", tone: "ok" },
  EXPIRED: { label: "Expired", tone: "warn" },
  NOT_SET: { label: "Not set", tone: "neutral" },
};
/** Stored but never tried (a service we can't test from here). */
const SAVED = { label: "Saved", tone: "neutral" } as const;

const TEST_TIMEOUT_MS = 8000;

function secretsKey(): string {
  const k = env().SECRETS_ENC_KEY;
  if (!k) throw new AppError(500, "SECRETS_ENC_KEY isn't set on the server, so keys can't be stored.");
  return k;
}

// a cheap read-only call per provider; 2xx means the key works
const TESTERS: Record<string, (key: string) => Promise<Response>> = {
  gemini: (key) => fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) }),
  resend: (key) => fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) }),
  whatsapp: (key) => fetch("https://graph.facebook.com/v19.0/me", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) }),
};

const FILTERS: FilterMap<Prisma.ApiCredentialWhereInput> = {
  provider: (v) => ({ service: v }),
  changed: (v) => when(days(v), (changedAt) => ({ changedAt })),
  tested: (v) => when(days(v), (lastTestedAt) => ({ lastTestedAt })),
};

const where = (p: ListParams, tab = p.tab): Prisma.ApiCredentialWhereInput => ({
  AND: [archiveScope(tab), STATUS[tab.toUpperCase()] ? { status: tab.toUpperCase() } : {}, ...filterWhere(p, FILTERS), p.q ? { OR: [{ label: has(p.q) }, { purpose: has(p.q) }, ...refSearch(p.q)] } : {}],
});

const SORTS: Record<string, (d: Prisma.SortOrder) => Prisma.ApiCredentialOrderByWithRelationInput> = {
  service: (d) => ({ label: d }),
  changed: (d) => ({ changedAt: { sort: d, nulls: "last" } }),
  tested: (d) => ({ lastTestedAt: { sort: d, nulls: "last" } }),
  state: (d) => ({ status: d }),
};

export async function listApiKeys(p: ListParams, take?: number): Promise<ListResult> {
  const [rows, total, counts] = await Promise.all([
    prisma.apiCredential.findMany({
      where: where(p),
      orderBy: orderFor(p.sort, SORTS, { label: "asc" }, { id: "asc" }),
      ...pageWindow(p, take),
      select: { id: true, service: true, label: true, purpose: true, last4: true, status: true, changedAt: true, lastTestedAt: true, archivedAt: true },
    }),
    prisma.apiCredential.count({ where: where(p) }),
    tabCounts(["all", "connected", "expired", "not_set", "archived"], (t) => prisma.apiCredential.count({ where: where(p, t) })),
  ]);
  return {
    total,
    counts,
    rows: rows.map(
      (r): Row => ({
        id: r.id,
        deleted: !!r.archivedAt,
        cells: {
          id: shortRef("KY", r.id),
          service: r.label,
          purpose: r.purpose,
          key: r.last4 ? `••••${r.last4}` : null,
          changed: formatDay(r.changedAt),
          tested: formatDay(r.lastTestedAt),
          state: r.status === "CONNECTED" && !r.lastTestedAt ? SAVED : (STATUS[r.status] ?? STATUS.NOT_SET!),
        },
        action: r.last4 ? {} : null,
        // never the key itself: leaving the field empty keeps the current one
        values: { service: r.service, label: r.label, purpose: r.purpose, key: "" },
      }),
    ),
  };
}

export async function apiKeyStats(): Promise<StatSet> {
  const n = (w: Prisma.ApiCredentialWhereInput) => prisma.apiCredential.count({ where: { ...notArchived(), ...w } });
  const [all, ok, expired, unset] = await Promise.all([n({}), n({ status: "CONNECTED" }), n({ status: "EXPIRED" }), n({ status: "NOT_SET" })]);
  return {
    total: { label: "Total services", value: all, icon: "key" },
    types: [{ label: "Expired", value: expired, icon: "alert", tone: "warn" }],
    ends: [
      { label: "Connected", value: ok, icon: "check", tone: "ok" },
      { label: "Not set", value: unset, icon: "ban", tone: "warn" },
    ],
  };
}

export type ApiKeyInput = { id?: string; service: string; label: string; purpose: string; key?: string };

export async function saveApiKey(actor: AdminActor, input: ApiKeyInput): Promise<{ id: string; created: boolean }> {
  const key = input.key?.trim() ?? "";
  const secret = key ? { keyEnc: seal(key, secretsKey()), last4: key.slice(-4), status: "CONNECTED", changedAt: new Date(), lastTestedAt: null } : {};
  const saved = await prisma.$transaction(async (tx) => {
    const clash = await tx.apiCredential.findFirst({ where: { service: input.service, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
    if (clash) throw conflict("That service already has a key. Edit it instead.", { service: "That service already has a key." });
    const data = { service: input.service, label: input.label, purpose: input.purpose, ...secret };
    let id = input.id;
    if (id) {
      if (!(await tx.apiCredential.findUnique({ where: { id }, select: { id: true } }))) throw notFound("We couldn't find that key.");
      await tx.apiCredential.update({ where: { id }, data });
    } else id = (await tx.apiCredential.create({ data, select: { id: true } })).id;
    await audit(tx, {
      actorId: actor.id,
      action: key ? "apikey.replaced" : "apikey.updated",
      entity: "apiCredential",
      entityId: id,
      after: { service: input.service, label: input.label },
      summary: key ? `Replaced ${input.label} key` : `Edited ${input.label}`,
      ip: actor.ip,
    });
    return { id, created: !input.id };
  });
  forgetStoredKey(input.service);
  return saved;
}

/** Whether "Test" can try this service from here. */
export const canTest = (service: string): boolean => service in TESTERS;

/** Calls the provider with the stored key; the result updates the status. */
export async function testApiKey(actor: AdminActor, id: string): Promise<{ ok: boolean; ms: number; detail: string }> {
  const row = await prisma.apiCredential.findUnique({ where: { id }, select: { service: true, label: true, keyEnc: true } });
  if (!row) throw notFound("We couldn't find that key.");
  if (!row.keyEnc) throw conflict("No key is set for this service yet.");
  const tester = TESTERS[row.service];
  if (!tester) throw conflict("We can't test this service from here yet.");
  const t0 = Date.now();
  let ok = false;
  let detail: string;
  try {
    const res = await tester(open(row.keyEnc, secretsKey()));
    ok = res.ok;
    detail = res.ok ? "answered" : `refused the key (${res.status})`;
  } catch {
    detail = "didn't answer";
  }
  const ms = Date.now() - t0;
  await prisma.$transaction(async (tx) => {
    await tx.apiCredential.update({ where: { id }, data: { status: ok ? "CONNECTED" : "EXPIRED", lastTestedAt: new Date() } });
    await audit(tx, { actorId: actor.id, action: "apikey.tested", entity: "apiCredential", entityId: id, after: { ok, ms }, summary: `Tested ${row.label}: ${ok ? "connected" : detail}`, ip: actor.ip });
  });
  return { ok, ms, detail };
}

/** For the numbers per filter. */
export const countApiKeys = (p: ListParams) => prisma.apiCredential.count({ where: where(p) });

/** The edit page's values. The key itself never leaves the server. */
export async function apiKeyForm(id: string): Promise<Record<string, string> | null> {
  const r = await prisma.apiCredential.findFirst({ where: { id, ...notArchived() } });
  return r && { service: r.service, label: r.label, purpose: r.purpose, key: "" };
}
