import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_GRANTS, type Grants } from "@/lib/access/modules";
import { prisma } from "@/server/db";
import { approveUser, listUsers, rejectUser, saveUser, saveUserPermissions, setUsersActive, userDetails } from "@/server/modules/admin/users";
import { parseListParams } from "@/lib/admin/resource";
import { insertUser, resetIdentity } from "./db";

// an agency's office phone is stored sealed
vi.hoisted(() => {
  process.env.PHONE_HASH_PEPPER = Buffer.alloc(32, 1).toString("base64");
  process.env.PHONE_ENC_KEY = Buffer.alloc(32, 2).toString("base64");
});
vi.mock("@/server/modules/auth/delivery", () => ({ notify: () => {}, deliverSecret: async () => {} }));

// DR-47 and DR-48 against the real database: approval, permissions and the hidden super admin.

const actor = async (grants: Grants = ALL_GRANTS) => ({ id: await insertUser({ kind: "STAFF" }), name: "Admin", grants });
const statusOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).status;
const grantsIn = async (userId: string) => Object.fromEntries((await prisma.userPermission.findMany({ where: { userId } })).map((r) => [r.module, r.actions]));

beforeEach(resetIdentity);
afterAll(() => prisma.$disconnect());

describe("approval", () => {
  it("approves a waiting agent once", async () => {
    const me = await actor();
    const id = await insertUser({ kind: "AGENT", status: "PENDING_APPROVAL" });
    await approveUser(me, id);
    expect(await statusOf(id)).toBe("ACTIVE");
    await expect(approveUser(me, id)).rejects.toThrow(/isn't waiting/);
  });

  it("unblocking a rejected account sends it back to waiting, never straight in", async () => {
    const me = await actor();
    const id = await insertUser({ kind: "AGENCY", status: "PENDING_APPROVAL" });
    await rejectUser(me, id, "Office address is wrong");
    expect(await statusOf(id)).toBe("SUSPENDED");
    await setUsersActive(me, [id], true);
    expect(await statusOf(id)).toBe("PENDING_APPROVAL");
    // and the on/off switch doesn't touch a waiting account
    expect(await setUsersActive(me, [id], false)).toBe(0);
  });

  it("an approved agent comes back active after being blocked", async () => {
    const me = await actor();
    const id = await insertUser({ kind: "AGENT", status: "PENDING_APPROVAL" });
    await approveUser(me, id);
    await setUsersActive(me, [id], false);
    expect(await statusOf(id)).toBe("SUSPENDED");
    await setUsersActive(me, [id], true);
    expect(await statusOf(id)).toBe("ACTIVE");
  });
});

describe("permissions", () => {
  it("saves any action for a customer and bumps the version", async () => {
    const me = await actor();
    const id = await insertUser({ kind: "AGENT" });
    await saveUserPermissions(me, id, { listings: ["view", "approve", "viewAll"], users: ["view"], packages: ["update"] });
    expect(await grantsIn(id)).toEqual({ listings: ["view", "viewAll", "approve"], users: ["view"], packages: ["view", "update"] });
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).permVersion).toBe(2);
  });

  it("nobody hands out more than they hold, or changes themselves", async () => {
    const me = await actor({ users: ["view", "create", "managePermissions"], leads: ["view"] });
    const id = await insertUser({ kind: "STAFF" });
    await saveUserPermissions(me, id, { settings: ["view", "update"], leads: ["view", "viewAll"] });
    expect(await grantsIn(id)).toEqual({ leads: ["view"] });
    await expect(saveUserPermissions(me, me.id, { settings: ["view"] })).rejects.toThrow(/your own/);

    const login = await saveUser(me, { kind: "STAFF", name: "New Person", email: "new@test.leads" });
    const created = await prisma.user.findUniqueOrThrow({ where: { email: login!.email } });
    expect(await grantsIn(created.id)).toEqual({ leads: ["view"] });
  });
});

describe("editing", () => {
  it("changes every field, and a new email has to be confirmed again", async () => {
    const me = await actor();
    const made = await saveUser(me, { kind: "AGENT", name: "Old Name", email: "old@test.leads" });
    const u = await prisma.user.update({ where: { email: made!.email }, data: { emailVerifiedAt: new Date() } });
    expect(u.source).toBe("ADMIN");
    await saveUser(me, { id: u.id, kind: "AGENCY", name: "New Name", email: "New@test.leads", agencyName: "New Homes", officeAddress: "Office 1, Blue Area", officePhone: "0511234567" });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { customer: true } })).toMatchObject({ kind: "AGENCY", fullName: "New Name", email: "new@test.leads", emailVerifiedAt: null, customer: { displayName: "New Homes", contactPerson: "New Name" } });
    await expect(saveUser(me, { id: u.id, kind: "STAFF", name: "New Name" })).rejects.toMatchObject({ errors: { kind: expect.any(String) } });
  });
});

describe("the super admin", () => {
  it("is not listed, counted or reachable", async () => {
    const me = await actor();
    const id = await insertUser({ kind: "STAFF", email: "super@test.leads" });
    await prisma.user.update({ where: { id }, data: { isSuperAdmin: true } });
    const list = await listUsers(parseListParams({}), undefined, me);
    expect(list.total).toBe(1);
    expect(list.rows.map((r) => r.id)).toEqual([me.id]);
    await expect(userDetails(id)).rejects.toThrow(/couldn't find/);
    await expect(saveUserPermissions(me, id, {})).rejects.toThrow(/couldn't find/);
    expect(await setUsersActive(me, [id], false)).toBe(0);
  });
});
