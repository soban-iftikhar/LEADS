import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import type { AdminActor } from "@/server/modules/admin/guard";
import { archiveRole, listTeam, saveMember, saveRole } from "@/server/modules/admin/team";
import { parseListParams } from "@/lib/admin/resource";
import { insertUser, resetIdentity } from "./db";

// Escalation and lock-out rules of Settings > Team / Roles, against the real database.

let superRoleId: string;

async function superActor(): Promise<AdminActor> {
  const id = await insertUser({ role: "ADMIN" });
  await prisma.user.update({ where: { id }, data: { adminRoleId: superRoleId } });
  return { id, name: "Super", grants: "all" };
}

beforeEach(async () => {
  await resetIdentity();
  await prisma.adminRole.deleteMany({ where: { system: false } });
  superRoleId = (await prisma.adminRole.findFirstOrThrow({ where: { system: true } })).id;
});
afterAll(() => prisma.$disconnect());

describe("roles", () => {
  it("normalises grants and refuses giving rights the editor lacks", async () => {
    const sup = await superActor();
    const { id } = await saveRole(sup, { name: "Editor", description: "", permissions: ["website:edit", "bogus:x"] });
    expect((await prisma.adminRole.findUniqueOrThrow({ where: { id } })).permissions).toEqual(["website:view", "website:edit"]);

    const editor: AdminActor = { id: sup.id, name: "E", grants: new Set(["team:view", "team:create", "website:view", "website:edit"]) };
    await expect(saveRole(editor, { name: "Too much", description: "", permissions: ["customers:edit"] })).rejects.toThrow(/only give rights you have/);
    await expect(saveRole(editor, { name: "Fine", description: "", permissions: ["website:edit"] })).resolves.toMatchObject({ created: true });
  });

  it("super admin role can't be edited, a role in use can't be removed", async () => {
    const sup = await superActor();
    await expect(saveRole(sup, { id: superRoleId, name: "Super Admin", description: "", permissions: [] })).rejects.toThrow(/can't be changed/);
    const { id } = await saveRole(sup, { name: "Viewer", description: "", permissions: ["overview:view"] });
    const m = await saveMember(sup, { name: "Viewer One", email: "v1@test.leads", roleId: id, status: "active" });
    expect(m.secrets?.password).toHaveLength(24);
    await expect(archiveRole(sup, id)).rejects.toThrow(/still have this role/);
  });
});

describe("members", () => {
  it("only a super admin hands out super admin", async () => {
    const sup = await superActor();
    const lead: AdminActor = { id: sup.id, name: "L", grants: new Set(["team:view", "team:create", "team:edit"]) };
    await expect(saveMember(lead, { name: "X Y", email: "x@test.leads", roleId: superRoleId, status: "active" })).rejects.toThrow(/Only a Super Admin/);
  });

  it("nobody demotes themselves, and the last super admin stays", async () => {
    const sup = await superActor();
    const { id: viewer } = await saveRole(sup, { name: "Viewer", description: "", permissions: ["overview:view"] });
    await expect(saveMember(sup, { id: sup.id, name: "Super", email: "", roleId: viewer, status: "active" })).rejects.toThrow(/your own role/);

    const other = await superActor();
    await expect(saveMember(other, { id: sup.id, name: "Super", email: "", roleId: viewer, status: "active" })).resolves.toMatchObject({ created: false });
    // `other` is now the only active super admin
    const third = await superActor();
    await saveMember(third, { id: other.id, name: "Other", email: "", roleId: viewer, status: "off" });
    const last: AdminActor = { id: sup.id, name: "S", grants: "all" };
    await expect(saveMember(last, { id: third.id, name: "Third", email: "", roleId: viewer, status: "active" })).rejects.toThrow(/last active Super Admin/);
  });

  it("switching a member off ends their sessions and lists them under Off", async () => {
    const sup = await superActor();
    const { id: roleId } = await saveRole(sup, { name: "Writer", description: "", permissions: ["website:edit"] });
    await saveMember(sup, { name: "Writer One", email: "w1@test.leads", roleId, status: "active" });
    const w = await prisma.user.findUniqueOrThrow({ where: { email: "w1@test.leads" } });
    await prisma.session.create({ data: { userId: w.id, tokenHash: "t1", expiresAt: new Date(Date.now() + 3600_000), absoluteExpiresAt: new Date(Date.now() + 86400_000) } });
    await saveMember(sup, { id: w.id, name: "Writer One", email: "", roleId, status: "off" });
    expect((await prisma.session.findFirstOrThrow({ where: { userId: w.id } })).revokedAt).not.toBeNull();
    const off = await listTeam(parseListParams({ tab: "off" }));
    expect(off.rows.map((r) => r.values?.email)).toEqual(["w1@test.leads"]);
  });
});
