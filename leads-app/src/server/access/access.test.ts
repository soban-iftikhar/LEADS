import "../../../test/env";
import { beforeEach, describe, expect, it, vi } from "vitest";

// grantsFor reads Postgres and caches in Redis; both are replaced by in-memory fakes here.
const db = vi.hoisted(() => ({ rows: [] as { module: string; actions: string[] }[], reads: 0 }));
const cache = vi.hoisted(() => new Map<string, string>());
const session = vi.hoisted(() => ({ auth: null as unknown }));

vi.mock("@/server/db", () => ({
  prisma: {
    userPermission: {
      findMany: async () => {
        db.reads++;
        return db.rows;
      },
    },
  },
}));
vi.mock("@/server/redis", () => ({
  redis: () => ({
    get: async (k: string) => cache.get(k) ?? null,
    set: async (k: string, v: string) => void cache.set(k, v),
  }),
}));
vi.mock("@/server/auth/two-factor", () => ({ STAFF_TWO_FACTOR: true }));
vi.mock("@/server/auth/current", () => ({ currentAuth: async () => session.auth }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

const { grantsFor, ownerScope, requirePagePermission, requirePermission } = await import("./index");

type Kind = "BUYER" | "OWNER" | "AGENT" | "AGENCY" | "STAFF";
type Status = "ACTIVE" | "PENDING_APPROVAL" | "SUSPENDED" | "DELETED";
const user = (over: Partial<{ id: string; kind: Kind; status: Status; isSuperAdmin: boolean; permVersion: number; phoneVerifiedAt: Date | null }> = {}) => ({
  id: "u1",
  kind: "STAFF" as Kind,
  status: "ACTIVE" as Status,
  isSuperAdmin: false,
  permVersion: 1,
  phoneVerifiedAt: new Date() as Date | null,
  ...over,
});
const signIn = (u: ReturnType<typeof user>, twoFactorPassed = true) => {
  session.auth = { user: { ...u, fullName: "Test", email: "t@test.leads", emailVerifiedAt: new Date() }, session: { twoFactorPassed } };
};

beforeEach(() => {
  db.rows = [];
  db.reads = 0;
  cache.clear();
  session.auth = null;
});

describe("grantsFor", () => {
  it("gives the super admin everything, whatever is saved", async () => {
    const g = await grantsFor(user({ isSuperAdmin: true }));
    expect(g.users).toContain("managePermissions");
    expect(db.reads).toBe(0);
  });

  it("gives customers whatever an admin saved for them", async () => {
    db.rows = [{ module: "leads", actions: ["view", "viewAll"] }, { module: "market", actions: ["view"] }];
    expect(await grantsFor(user({ kind: "OWNER" }))).toEqual({ leads: ["view", "viewAll"], market: ["view"] });
  });

  it("gives disabled users and buyers nothing, pending users only their profile", async () => {
    db.rows = [{ module: "leads", actions: ["view"] }];
    expect(await grantsFor(user({ status: "SUSPENDED" }))).toEqual({});
    expect(await grantsFor(user({ kind: "BUYER" }))).toEqual({});
    expect(Object.keys(await grantsFor(user({ kind: "AGENT", status: "PENDING_APPROVAL" })))).toEqual(["notifications", "profile"]);
    // an owner without a verified WhatsApp number keeps their grants; changes ask for it (DR-56)
    expect(await grantsFor(user({ kind: "OWNER", phoneVerifiedAt: null, permVersion: 9 }))).toEqual({ leads: ["view"] });
  });

  it("caches per permission version, so a bumped version re-reads at once", async () => {
    db.rows = [{ module: "campaigns", actions: ["view"] }];
    await grantsFor(user());
    await grantsFor(user());
    expect(db.reads).toBe(1);
    db.rows = [{ module: "campaigns", actions: ["view", "run"] }];
    expect(await grantsFor(user({ permVersion: 2 }))).toEqual({ campaigns: ["view", "run"] });
    expect(db.reads).toBe(2);
  });
});

describe("requirePermission", () => {
  it("refuses signed-out callers and buyers with 401", async () => {
    await expect(requirePermission("leads:view")).rejects.toMatchObject({ status: 401 });
    signIn(user({ kind: "BUYER" }));
    await expect(requirePermission("leads:view")).rejects.toMatchObject({ status: 401 });
  });

  it("refuses staff before the authenticator step", async () => {
    db.rows = [{ module: "leads", actions: ["view"] }];
    signIn(user(), false);
    await expect(requirePermission("leads:view")).rejects.toMatchObject({ status: 401 });
  });

  it("answers 403 without the permission, and the actor with it", async () => {
    db.rows = [{ module: "campaigns", actions: ["view"] }];
    signIn(user());
    await expect(requirePermission("campaigns:run")).rejects.toMatchObject({ status: 403 });
    await expect(requirePermission("campaigns:view")).resolves.toMatchObject({ id: "u1", kind: "STAFF" });
  });

  it("lets a customer without a verified number look, but not change anything (DR-56)", async () => {
    db.rows = [{ module: "listings", actions: ["view", "create"] }];
    signIn(user({ kind: "OWNER", phoneVerifiedAt: null, permVersion: 7 }));
    await expect(requirePermission("listings:view")).resolves.toMatchObject({ kind: "OWNER" });
    await expect(requirePermission("listings:create")).rejects.toMatchObject({ status: 403, message: "Verify your WhatsApp number first." });
    await expect(requirePagePermission("listings:create", "/listings/new")).rejects.toThrow("redirect:/verify-phone?next=%2Flistings%2Fnew");
  });

  it("sends a page without the permission to the panel home", async () => {
    signIn(user());
    await expect(requirePagePermission("campaigns:view", "/admin/outreach/campaigns")).rejects.toThrow("redirect:/");
  });

  it("sends a signed-out page visit to log in, keeping the path", async () => {
    await expect(requirePagePermission("leads:view", "/leads/1")).rejects.toThrow(`redirect:/login?next=${encodeURIComponent("/leads/1")}`);
  });
});

describe("ownerScope", () => {
  it("limits to the actor's rows without view all", () => {
    expect(ownerScope({ id: "u1", grants: { leads: ["view"] } }, "leads", "customerId")).toEqual({ customerId: "u1" });
  });

  it("is open with view all", () => {
    expect(ownerScope({ id: "u1", grants: { leads: ["view", "viewAll"] } }, "leads", "customerId")).toEqual({});
  });

  it("never filters modules that have no owner", () => {
    expect(ownerScope({ id: "u1", grants: { market: ["view"] } }, "market", "userId")).toEqual({});
  });
});
